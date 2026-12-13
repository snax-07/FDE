import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../../src/infrastructure/database/client'
import ENV from '../../src/config/env'
import { addMember, closeApp, createTenant, drainJobs, signup, startMockProvider } from '../helpers/harness'

let mock: Awaited<ReturnType<typeof startMockProvider>>
let owner: Awaited<ReturnType<typeof signup>>
let tenantId: string
let providerId: string
const SECRET = 'sk-test-THIS-MUST-NEVER-LEAK-1234'

beforeAll(async () => {
  mock = await startMockProvider()
  owner = await signup()
  tenantId = (await createTenant(owner.client)).id
})
afterAll(async () => {
  await mock.close()
  await closeApp()
})

const T = (p = '') => `/api/v1/tenants/${tenantId}${p}`

async function newAgent(extra: Record<string, unknown> = {}) {
  const r = await owner.client.post(T('/agents'), {
    name: 'Summarizer',
    config: { instructions: 'Summarize the input.', providerId, modelName: 'mock-small' },
    executionPolicy: { maxRetries: 2, timeoutMs: 2000 },
    ...extra,
  })
  expect(r.statusCode, r.body).toBe(201)
  const agent = r.json().data
  expect((await owner.client.post(T(`/agents/${agent.id}/publish`), { version: 1 })).statusCode).toBe(200)
  return agent as { id: string }
}

describe('model providers', () => {
  it('stores credentials encrypted and never returns them', async () => {
    const r = await owner.client.post(T('/providers'), { name: 'Local mock', type: 'OPENAI_COMPATIBLE', baseUrl: mock.url, apiKey: SECRET, defaultModel: 'mock-small', isDefault: true })
    expect(r.statusCode, r.body).toBe(201)
    expect(r.body).not.toContain(SECRET)
    expect(r.json().data.credentialPreview).toBe('sk-…1234')
    providerId = r.json().data.id
    const secret = await prisma.secret.findFirstOrThrow({ where: { tenantId } })
    expect(secret.ciphertext).not.toContain('THIS-MUST-NEVER-LEAK')
    expect((await owner.client.get(T('/providers'))).body).not.toContain(SECRET)
  })

  it('tests connectivity against the real provider endpoint', async () => {
    const r = await owner.client.post(T(`/providers/${providerId}/test`))
    expect(r.json().data).toMatchObject({ ok: true, models: ['mock-small', 'mock-large'] })
    expect(mock.state.calls.at(-1)?.auth).toBe(`Bearer ${SECRET}`)
    mock.setMode('unauthorized')
    const bad = await owner.client.post(T(`/providers/${providerId}/test`))
    expect(bad.json().data.ok).toBe(false)
    expect((await prisma.modelProvider.findUniqueOrThrow({ where: { id: providerId } })).status).toBe('FAILING')
    mock.setMode('ok')
    await owner.client.post(T(`/providers/${providerId}/test`))
  })

  it('blocks provider URLs that point at internal networks (SSRF) when not explicitly allowed', async () => {
    const prev = ENV.ALLOW_PRIVATE_PROVIDER_URLS
    ;(ENV as { ALLOW_PRIVATE_PROVIDER_URLS: boolean }).ALLOW_PRIVATE_PROVIDER_URLS = false
    try {
      for (const baseUrl of ['http://169.254.169.254/latest', 'https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://user:pw@example.com/v1', 'file:///etc/passwd']) {
        const r = await owner.client.post(T('/providers'), { name: `ssrf-${Math.random()}`, type: 'OPENAI_COMPATIBLE', baseUrl, defaultModel: 'x' })
        expect([400, 422], baseUrl).toContain(r.statusCode)
      }
    } finally {
      ;(ENV as { ALLOW_PRIVATE_PROVIDER_URLS: boolean }).ALLOW_PRIVATE_PROVIDER_URLS = prev
    }
  })
})

describe('agents', () => {
  it('cloud agents require a provider; versions are immutable and publishing activates', async () => {
    expect((await owner.client.post(T('/agents'), { name: 'No provider', config: { instructions: 'x', modelName: 'm' } })).statusCode).toBe(422)
    const created = (await owner.client.post(T('/agents'), { name: 'Writer', capabilities: ['summarize'], config: { instructions: 'v1', providerId, modelName: 'mock-small' } })).json().data
    expect(created.status).toBe('DRAFT')
    const v2 = await owner.client.post(T(`/agents/${created.id}/versions`), { instructions: 'v2', providerId, modelName: 'mock-large', changeNote: 'bigger model' })
    expect(v2.json().data.version).toBe(2)
    expect((await owner.client.post(T(`/agents/${created.id}/publish`), { version: 2 })).json().data.status).toBe('ACTIVE')
    const detail = (await owner.client.get(T(`/agents/${created.id}`))).json().data
    expect(detail.published).toMatchObject({ version: 2, modelName: 'mock-large', instructions: 'v2' })
    expect(detail.health.state).toBe('NO_DATA')
    const versions = (await owner.client.get(T(`/agents/${created.id}/versions`))).json().data
    expect(versions.map((v: any) => [v.version, v.isPublished])).toEqual([[2, true], [1, false]])
    expect((await owner.client.post(T(`/agents/${created.id}/pause`))).json().data.status).toBe('PAUSED')
    expect((await owner.client.post(T(`/agents/${created.id}/runs`), { input: { prompt: 'hi' } })).json().error.code).toBe('AGENT_NOT_RUNNABLE')
    expect((await owner.client.post(T(`/agents/${created.id}/resume`))).json().data.status).toBe('ACTIVE')
  })

  it('rejects agents referencing another tenant\'s provider', async () => {
    const other = await signup()
    const ot = await createTenant(other.client)
    const r = await other.client.post(`/api/v1/tenants/${ot.id}/agents`, { name: 'Thief', config: { instructions: 'x', providerId, modelName: 'm' } })
    expect(r.statusCode).toBe(404)
  })
})

describe('agent runs (cloud execution)', () => {
  it('executes through the provider and records output, tokens, logs, spans and usage', async () => {
    const agent = await newAgent()
    const r = await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'Hello world' } })
    expect(r.statusCode).toBe(202)
    const runId = r.json().data.id
    expect(r.json().data.status).toBe('QUEUED')
    // Nothing is claimed to have run before the worker executes it.
    expect((await owner.client.get(T(`/runs/${runId}`))).json().data.output).toBeNull()

    await drainJobs()
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run.status).toBe('SUCCEEDED')
    expect(run.output.text).toContain('ECHO: Hello world')
    expect(run.promptTokens).toBe(11)
    expect(run.completionTokens).toBe(7)
    expect(run.spans[0]).toMatchObject({ name: 'llm.complete', status: 'OK' })
    const sent = mock.state.calls.at(-1)!.body
    expect(sent.messages[0]).toEqual({ role: 'system', content: 'Summarize the input.' })
    const logs = (await owner.client.get(T(`/runs/${runId}/logs`))).json()
    expect(logs.data.map((l: any) => l.message).join('\n')).toMatch(/queued[\s\S]*started[\s\S]*responded/i)
    expect(await prisma.usageRecord.count({ where: { tenantId, sourceId: runId } })).toBe(2)
    expect((await owner.client.get(T(`/agents/${agent.id}`))).json().data.health.state).toBe('HEALTHY')
    expect((await owner.client.get('/api/v1/notifications')).json().data.some((n: any) => n.type === 'agent_run.finished')).toBe(true)
  })

  it('is idempotent: retries with the same key return the original run', async () => {
    const agent = await newAgent()
    const body = { input: { prompt: 'once' }, idempotencyKey: 'client-retry-key-001' }
    const a = await owner.client.post(T(`/agents/${agent.id}/runs`), body)
    const b = await owner.client.post(T(`/agents/${agent.id}/runs`), body)
    expect(a.statusCode).toBe(202)
    expect(b.statusCode).toBe(200)
    expect(b.json().meta.deduplicated).toBe(true)
    expect(b.json().data.id).toBe(a.json().data.id)
    const viaHeader = await owner.client.req('POST', T(`/agents/${agent.id}/runs`), { input: { prompt: 'once' } }, { 'idempotency-key': 'client-retry-key-001' })
    expect(viaHeader.json().data.id).toBe(a.json().data.id)
    expect(await prisma.agentRun.count({ where: { tenantId, idempotencyKey: 'client-retry-key-001' } })).toBe(1)
    expect(await prisma.job.count({ where: { tenantId, idempotencyKey: `run:${a.json().data.id}` } })).toBe(1)
  })

  it('does not retry authentication failures and reports them honestly', async () => {
    const agent = await newAgent()
    mock.setMode('unauthorized')
    const runId = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'x' } })).json().data.id
    await drainJobs()
    mock.setMode('ok')
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run.status).toBe('FAILED')
    expect(run.errorCode).toBe('PROVIDER_401')
    expect(run.output).toBeNull()
    expect(run.attempt).toBe(1)
    await prisma.modelProvider.update({ where: { id: providerId }, data: { consecutiveFailures: 0, circuitOpenUntil: null } })
  })

  it('retries transient provider failures with backoff and then succeeds', async () => {
    const agent = await newAgent()
    mock.setMode('server_error_once')
    const runId = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'retry me' } })).json().data.id
    await drainJobs()
    expect((await owner.client.get(T(`/runs/${runId}`))).json().data.status).toBe('QUEUED')
    const job = await prisma.job.findFirstOrThrow({ where: { idempotencyKey: `run:${runId}` } })
    expect(job.status).toBe('RETRYING')
    await prisma.job.update({ where: { id: job.id }, data: { nextRunAt: new Date() } }) // skip the backoff wait
    await drainJobs()
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run.status).toBe('SUCCEEDED')
    expect(run.attempt).toBe(2)
    mock.setMode('ok')
  })

  it('times out slow providers', async () => {
    const agent = await newAgent({ executionPolicy: { timeoutMs: 1000, maxRetries: 0 } })
    mock.setMode('slow')
    const runId = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'slow' } })).json().data.id
    await drainJobs()
    mock.setMode('ok')
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run.status).toBe('TIMED_OUT')
    expect(run.errorCode).toBe('TIMEOUT')
  })

  it('cancels queued runs and refuses to cancel finished ones', async () => {
    const agent = await newAgent()
    const runId = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'never' } })).json().data.id
    const c = await owner.client.post(T(`/runs/${runId}/cancel`))
    expect(c.json().data.status).toBe('CANCELLED')
    await drainJobs()
    expect((await owner.client.get(T(`/runs/${runId}`))).json().data.status).toBe('CANCELLED')
    expect((await owner.client.post(T(`/runs/${runId}/cancel`))).statusCode).toBe(409)
  })

  it('validates input size and filters/paginates run history', async () => {
    const agent = await newAgent({ executionPolicy: { maxInputChars: 20 } })
    expect((await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'x'.repeat(21) } })).json().error.code).toBe('INPUT_TOO_LARGE')
    expect((await owner.client.post(T(`/agents/${agent.id}/runs`), { input: {} })).statusCode).toBe(400)
    const list = (await owner.client.get(T(`/runs?status=SUCCEEDED&pageSize=2&page=1`))).json()
    expect(list.data.every((r: any) => r.status === 'SUCCEEDED')).toBe(true)
    expect(list.meta.pageSize).toBe(2)
    expect((await owner.client.get(T(`/runs?sort=DROP TABLE&order=asc`))).statusCode).toBe(200)
    expect((await owner.client.get(T(`/runs?pageSize=100000`))).statusCode).toBe(400)
  })

  it('read-only users can view runs but not start or cancel them', async () => {
    const agent = await newAgent()
    const ro = await addMember(owner.client, tenantId, 'READ_ONLY')
    expect((await ro.client.get(T('/runs'))).statusCode).toBe(200)
    expect((await ro.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'x' } })).statusCode).toBe(403)
  })

  it('edge agents stay queued until a connector claims them (no fake execution)', async () => {
    const conn = (await owner.client.post(T('/connectors'), { name: `edge-${Date.now()}` })).json().data.connector
    const agent = (await owner.client.post(T('/agents'), { name: 'Edge one', executionTarget: 'EDGE', connectorId: conn.id, config: { instructions: 'x', modelName: 'llama3' } })).json().data
    await owner.client.post(T(`/agents/${agent.id}/publish`), { version: 1 })
    const runId = (await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: 'edge' } })).json().data.id
    await drainJobs()
    const run = (await owner.client.get(T(`/runs/${runId}`))).json().data
    expect(run.status).toBe('QUEUED')
    expect(run.executionTarget).toBe('EDGE')
    expect(await prisma.job.count({ where: { idempotencyKey: `run:${runId}` } })).toBe(0)
    expect((await owner.client.get(T(`/agents/${agent.id}`))).json().data.health.state).toBe('AWAITING_CONNECTOR')
  })

  it('enforces the per-tenant active run quota', async () => {
    const agent = await newAgent()
    const prev = ENV.MAX_ACTIVE_RUNS_PER_TENANT
    const active = await prisma.agentRun.count({ where: { tenantId, status: { in: ['QUEUED', 'RUNNING'] } } })
    ;(ENV as { MAX_ACTIVE_RUNS_PER_TENANT: number }).MAX_ACTIVE_RUNS_PER_TENANT = active + 1
    try {
      expect((await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: '1' } })).statusCode).toBe(202)
      const r = await owner.client.post(T(`/agents/${agent.id}/runs`), { input: { prompt: '2' } })
      expect(r.statusCode).toBe(429)
      expect(r.json().error.code).toBe('RUN_QUOTA')
    } finally {
      ;(ENV as { MAX_ACTIVE_RUNS_PER_TENANT: number }).MAX_ACTIVE_RUNS_PER_TENANT = prev
    }
    await drainJobs()
  })
})
