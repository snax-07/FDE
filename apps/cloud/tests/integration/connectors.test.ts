import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { prisma } from '../../src/infrastructure/database/client'
import { connectorMaintenance } from '../../src/modules/connectors/connectors.service'
import { closeApp, ConnectorSim, createTenant, signup } from '../helpers/harness'

let owner: Awaited<ReturnType<typeof signup>>
let tenantId: string
const T = (p = '') => `/api/v1/tenants/${tenantId}${p}`

beforeAll(async () => {
  owner = await signup()
  tenantId = (await createTenant(owner.client)).id
})
afterAll(closeApp)

async function enrolled(name = `edge-${Math.random().toString(36).slice(2, 8)}`) {
  const created = (await owner.client.post(T('/connectors'), { name })).json().data
  const sim = new ConnectorSim()
  const reg = await sim.register(created.enrollmentToken)
  expect(reg.statusCode, reg.body).toBe(201)
  return { sim, connector: created.connector, token: created.enrollmentToken as string }
}

async function edgeAgentWithRun(connectorId: string, prompt = 'edge work') {
  const agent = (await owner.client.post(T('/agents'), { name: `Edge ${Math.random()}`, executionTarget: 'EDGE', connectorId, config: { instructions: 'Be local.', modelName: 'llama3' } })).json().data
  await owner.client.post(T(`/agents/${agent.id}/publish`), { version: 1 })
  const run = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt } })).json().data
  return { agent, runId: run.id as string }
}

describe('enrollment', () => {
  it('shows the enrollment token once and stores only its hash', async () => {
    const r = await owner.client.post(T('/connectors'), { name: 'once' })
    const { connector, enrollmentToken } = r.json().data
    expect(enrollmentToken).toMatch(/^fo_enroll_/)
    const row = await prisma.edgeConnector.findUniqueOrThrow({ where: { id: connector.id } })
    expect(row.enrollmentTokenHash).not.toBe(enrollmentToken)
    expect((await owner.client.get(T(`/connectors/${connector.id}`))).body).not.toContain(enrollmentToken)
  })

  it('tokens are single-use and expire; unknown tokens are rejected', async () => {
    const { token } = await enrolled()
    expect((await new ConnectorSim().register(token)).statusCode).toBe(401)
    expect((await new ConnectorSim().register('fo_enroll_' + 'x'.repeat(43))).statusCode).toBe(401)

    const c = (await owner.client.post(T('/connectors'), { name: 'expiring' })).json().data
    await prisma.edgeConnector.update({ where: { id: c.connector.id }, data: { enrollmentExpiresAt: new Date(Date.now() - 1) } })
    expect((await new ConnectorSim().register(c.enrollmentToken)).statusCode).toBe(401)
    // Rejections tied to a known connector land in the tenant chain; unknown tokens in the platform chain.
    expect(await prisma.auditLog.count({ where: { tenantId, action: 'connector.registration_rejected' } })).toBeGreaterThanOrEqual(1)
    expect(await prisma.auditLog.count({ where: { tenantId: null, action: 'connector.registration_rejected' } })).toBeGreaterThanOrEqual(2)
  })

  it('rejects non-Ed25519 keys and key reuse across connectors', async () => {
    const c1 = (await owner.client.post(T('/connectors'), { name: 'rsa' })).json().data
    const sim = new ConnectorSim()
    sim.publicKeyPem = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ format: 'pem', type: 'spki' }).toString()
    expect((await sim.register(c1.enrollmentToken)).statusCode).toBe(400)

    const { sim: registered } = await enrolled()
    const c2 = (await owner.client.post(T('/connectors'), { name: 'dupe-key' })).json().data
    const copy = new ConnectorSim()
    copy.publicKeyPem = registered.publicKeyPem
    expect((await copy.register(c2.enrollmentToken)).statusCode).toBe(409)
  })
})

describe('signed requests', () => {
  it('heartbeat marks the connector online and returns sync info', async () => {
    const { sim, connector } = await enrolled()
    const r = await sim.call('POST', '/heartbeat', { status: 'ok', activeRuns: 0, cpuPercent: 12.5, memoryMb: 512 })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json().data).toMatchObject({ configVersion: 1, heartbeatIntervalSec: 30, pendingRuns: 0 })
    const detail = (await owner.client.get(T(`/connectors/${connector.id}`))).json().data
    expect(detail.status).toBe('ONLINE')
    expect(detail.heartbeats).toHaveLength(1)
  })

  it('rejects replayed nonces, stale timestamps, wrong keys, tampered bodies and forged ids', async () => {
    const { sim } = await enrolled()
    const nonce = 'fixed-nonce-0123456789abcdef'
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { nonce })).statusCode).toBe(200)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { nonce })).statusCode).toBe(401) // replay
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { ts: Math.floor(Date.now() / 1000) - 3600 })).statusCode).toBe(401)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { ts: Math.floor(Date.now() / 1000) + 3600 })).statusCode).toBe(401)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { key: generateKeyPairSync('ed25519').privateKey })).statusCode).toBe(401)

    // Tampered body: signature computed for a different payload.
    const { getApp } = await import('../helpers/harness')
    const app = await getApp()
    const url = '/api/v1/connector/heartbeat'
    const headers = sim.headers('POST', url, JSON.stringify({ status: 'ok' }))
    expect((await app.inject({ method: 'POST', url, payload: JSON.stringify({ status: 'draining' }), headers })).statusCode).toBe(401)

    // Forged identity: valid signature by attacker's key, victim's connector id.
    const { sim: victim } = await enrolled()
    const attacker = new ConnectorSim()
    expect((await attacker.call('POST', '/heartbeat', { status: 'ok' }, { id: victim.connectorId })).statusCode).toBe(401)
    // Unsigned / malformed.
    expect((await app.inject({ method: 'POST', url, payload: {} })).statusCode).toBe(401)
    expect(await prisma.auditLog.count({ where: { tenantId, action: 'connector.request_rejected' } })).toBeGreaterThanOrEqual(5)
  })

  it('revoked connectors are rejected even with valid signatures', async () => {
    const { sim, connector } = await enrolled()
    expect((await owner.client.post(T(`/connectors/${connector.id}/revoke`))).statusCode).toBe(200)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' })).statusCode).toBe(401)
  })
})

describe('edge run execution contract', () => {
  it('claim → logs → complete, with results visible in the dashboard API', async () => {
    const { sim, connector } = await enrolled()
    const { agent, runId } = await edgeAgentWithRun(connector.id, 'summarize locally')
    const cfg = (await sim.call('GET', '/config')).json().data
    expect(cfg.agents.map((a: any) => a.id)).toContain(agent.id)

    const claimed = (await sim.call('POST', '/runs/claim', { max: 5 })).json().data
    expect(claimed).toHaveLength(1)
    expect(claimed[0]).toMatchObject({ runId, instructions: 'Be local.', model: 'llama3', input: { prompt: 'summarize locally' } })
    expect((await sim.call('POST', '/runs/claim', { max: 5 })).json().data).toHaveLength(0) // no double claim

    expect((await sim.call('POST', `/runs/${runId}/logs`, { entries: [{ level: 'INFO', message: 'model loaded' }] })).statusCode).toBe(200)
    const lease = (await sim.call('POST', `/runs/${runId}/lease`)).json().data
    expect(lease.cancelRequested).toBe(false)

    const done = await sim.call('POST', `/runs/${runId}/complete`, { status: 'SUCCEEDED', output: { text: 'local summary' }, usage: { promptTokens: 5, completionTokens: 3 } })
    expect(done.statusCode, done.body).toBe(200)
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run).toMatchObject({ status: 'SUCCEEDED', output: { text: 'local summary' }, promptTokens: 5 })
    const logs = (await owner.client.get(T(`/runs/${runId}/logs`))).json().data
    expect(logs.some((l: any) => l.source.startsWith('connector:') && l.message === 'model loaded')).toBe(true)

    // Replayed completion (new nonce) cannot flip a finished run.
    expect((await sim.call('POST', `/runs/${runId}/complete`, { status: 'FAILED', error: 'late' })).statusCode).toBe(409)
    expect((await owner.client.get(T(`/runs/${runId}`))).json().data.status).toBe('SUCCEEDED')
  })

  it('a connector cannot see, claim or report runs belonging to another connector or tenant', async () => {
    const { connector: mine } = await enrolled()
    const { runId } = await edgeAgentWithRun(mine.id)

    const { sim: sameTenantOther } = await enrolled()
    expect((await sameTenantOther.call('POST', '/runs/claim', { max: 5 })).json().data).toHaveLength(0)
    expect((await sameTenantOther.call('POST', `/runs/${runId}/complete`, { status: 'SUCCEEDED', output: { text: 'forged' } })).statusCode).toBe(404)

    const stranger = await signup()
    const st = await createTenant(stranger.client)
    const c = (await stranger.client.post(`/api/v1/tenants/${st.id}/connectors`, { name: 'foreign' })).json().data
    const foreign = new ConnectorSim()
    await foreign.register(c.enrollmentToken)
    expect((await foreign.call('POST', `/runs/${runId}/complete`, { status: 'SUCCEEDED', output: { text: 'forged' } })).statusCode).toBe(404)
    expect((await foreign.call('POST', `/runs/${runId}/logs`, { entries: [{ message: 'x' }] })).statusCode).toBe(404)
    expect((await prisma.agentRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe('QUEUED')
  })

  it('cancellation is delivered through the lease endpoint', async () => {
    const { sim, connector } = await enrolled()
    const { runId } = await edgeAgentWithRun(connector.id)
    await sim.call('POST', '/runs/claim', { max: 1 })
    await owner.client.post(T(`/runs/${runId}/cancel`))
    expect((await sim.call('POST', `/runs/${runId}/lease`)).json().data.cancelRequested).toBe(true)
    await sim.call('POST', `/runs/${runId}/complete`, { status: 'CANCELLED', error: 'cancelled by user', errorCode: 'CANCELLED' })
    expect((await owner.client.get(T(`/runs/${runId}`))).json().data.status).toBe('CANCELLED')
  })

  it('expired leases are re-queued, then timed out when retries are exhausted; silent connectors go offline', async () => {
    const { sim, connector } = await enrolled()
    await sim.call('POST', '/heartbeat', { status: 'ok' })
    const { runId } = await edgeAgentWithRun(connector.id)
    await sim.call('POST', '/runs/claim', { max: 1 })
    await prisma.agentRun.update({ where: { id: runId }, data: { leaseExpiresAt: new Date(Date.now() - 1000) } })
    await connectorMaintenance()
    expect((await prisma.agentRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe('QUEUED')

    await prisma.agentRun.update({ where: { id: runId }, data: { status: 'RUNNING', attempt: 10, leaseExpiresAt: new Date(Date.now() - 1000) } })
    await connectorMaintenance()
    expect((await prisma.agentRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe('TIMED_OUT')

    await prisma.edgeConnector.update({ where: { id: connector.id }, data: { lastSeenAt: new Date(Date.now() - 3600_000) } })
    await connectorMaintenance()
    expect((await prisma.edgeConnector.findUniqueOrThrow({ where: { id: connector.id } })).status).toBe('OFFLINE')
  })

  it('revoking a connector fails its in-flight runs', async () => {
    const { connector } = await enrolled()
    const { runId } = await edgeAgentWithRun(connector.id)
    await owner.client.post(T(`/connectors/${connector.id}/revoke`))
    expect((await prisma.agentRun.findUniqueOrThrow({ where: { id: runId } })).errorCode).toBe('CONNECTOR_REVOKED')
  })

  it('key rotation: old key stops working, new key works', async () => {
    const { sim } = await enrolled()
    const next = generateKeyPairSync('ed25519')
    const r = await sim.call('POST', '/keys/rotate', { newPublicKey: next.publicKey.export({ format: 'pem', type: 'spki' }).toString() })
    expect(r.statusCode, r.body).toBe(200)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' })).statusCode).toBe(401)
    expect((await sim.call('POST', '/heartbeat', { status: 'ok' }, { key: next.privateKey })).statusCode).toBe(200)
  })

  it('config changes bump the config version seen by the connector', async () => {
    const { sim, connector } = await enrolled()
    await owner.client.patch(T(`/connectors/${connector.id}`), { config: { logLevel: 'debug' } })
    const hb = (await sim.call('POST', '/heartbeat', { status: 'ok' })).json().data
    expect(hb.configVersion).toBe(2)
    expect((await sim.call('GET', '/config')).json().data.config).toEqual({ logLevel: 'debug' })
  })
})
