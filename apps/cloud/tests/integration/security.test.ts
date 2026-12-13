import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import { prisma } from '../../src/infrastructure/database/client'
import ENV from '../../src/config/env'
import { buildApp } from '../../src/app'
import { Client, closeApp, createTenant, getApp, signup, STRONG_PASSWORD } from '../helpers/harness'

let owner: Awaited<ReturnType<typeof signup>>
let tenantId: string
const T = (p = '') => `/api/v1/tenants/${tenantId}${p}`

beforeAll(async () => {
  owner = await signup()
  tenantId = (await createTenant(owner.client)).id
})
afterAll(closeApp)

describe('API keys', () => {
  it('are shown once, hashed at rest, scoped, and revocable', async () => {
    const r = await owner.client.post(T('/api-keys'), { name: 'ci', scopes: ['AGENT_READ', 'TENANT_READ'], expiresInDays: 30 })
    expect(r.statusCode).toBe(201)
    const { key, id } = r.json().data
    expect(key).toMatch(/^fo_test_/)
    expect(await prisma.apiKey.count({ where: { keyHash: key } })).toBe(0)
    expect((await owner.client.get(T('/api-keys'))).body).not.toContain(key)

    const api = new Client()
    api.bearer = key
    expect((await api.get(T('/agents'))).statusCode).toBe(200)
    expect((await api.post(T('/connectors'), { name: 'x' })).statusCode).toBe(403) // outside scopes
    expect((await api.get('/api/v1/auth/me')).statusCode).toBe(403) // user-only endpoint
    expect((await api.get('/api/v1/tenants')).statusCode).toBe(403)

    const other = await signup()
    const ot = await createTenant(other.client)
    expect((await api.get(`/api/v1/tenants/${ot.id}/agents`)).statusCode).toBe(404) // bound to one tenant

    expect((await owner.client.delete(T(`/api-keys/${id}`))).statusCode).toBe(204)
    expect((await api.get(T('/agents'))).statusCode).toBe(401)
    expect(await prisma.auditLog.count({ where: { tenantId, action: { in: ['api_key.created', 'api_key.revoked'] } } })).toBe(2)
  })

  it('cannot be granted reserved or unheld permissions and expire', async () => {
    expect((await owner.client.post(T('/api-keys'), { name: 'bad', scopes: ['API_KEY_CREATE'], expiresInDays: 1 })).json().error.code).toBe('RESERVED_SCOPE')
    expect((await owner.client.post(T('/api-keys'), { name: 'bad', scopes: ['NOT_A_PERMISSION'], expiresInDays: 1 })).json().error.code).toBe('UNKNOWN_SCOPE')
    expect((await owner.client.post(T('/api-keys'), { name: 'bad', scopes: ['AGENT_READ'], expiresInDays: 9999 })).statusCode).toBe(400)
    const { key, id } = (await owner.client.post(T('/api-keys'), { name: 'short', scopes: ['AGENT_READ'], expiresInDays: 1 })).json().data
    await prisma.apiKey.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1) } })
    const api = new Client()
    api.bearer = key
    expect((await api.get(T('/agents'))).statusCode).toBe(401)
  })
})

describe('audit log integrity', () => {
  it('is hash-chained and verifiable', async () => {
    const r = await owner.client.post(T('/audit-logs/verify'))
    expect(r.json().data.ok).toBe(true)
    expect(r.json().data.checked).toBeGreaterThan(2)
    const page = (await owner.client.get(T('/audit-logs?pageSize=5&order=asc'))).json()
    expect(page.data[0].action).toBe('tenant.created')
  })

  it('rejects UPDATE, DELETE and TRUNCATE at the database layer', async () => {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
    await client.connect()
    try {
      await expect(client.query(`UPDATE "AuditLog" SET action = 'tampered' WHERE "tenantId" = $1`, [tenantId])).rejects.toThrow(/append-only/)
      await expect(client.query(`DELETE FROM "AuditLog" WHERE "tenantId" = $1`, [tenantId])).rejects.toThrow(/append-only/)
      await expect(client.query(`TRUNCATE "AuditLog"`)).rejects.toThrow(/append-only/)
    } finally {
      await client.end()
    }
  })

  it('detects tampering when the trigger is bypassed', async () => {
    const { verifyAuditChain } = await import('../../src/modules/audit/audit.service')
    // Simulate an attacker with direct DB access who disables the trigger.
    const t2 = await createTenant(owner.client)
    const c2 = new pg.Client({ connectionString: process.env.DATABASE_URL })
    await c2.connect()
    await c2.query('ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_update')
    await c2.query(`UPDATE "AuditLog" SET metadata = '{"name":"evil"}' WHERE "tenantId" = $1 AND seq = 1`, [t2.id])
    await c2.query('ALTER TABLE "AuditLog" ENABLE TRIGGER audit_log_no_update')
    await c2.end()
    expect(await verifyAuditChain(t2.id)).toMatchObject({ ok: false, brokenAtSeq: 1 })
    expect((await verifyAuditChain(tenantId)).ok).toBe(true)
  })
})

describe('secret exposure', () => {
  it('no plaintext password, session token, API key or provider credential is persisted anywhere', async () => {
    const { client, email } = await signup({ password: 'unique-pass-phrase-zz91' })
    const t = await createTenant(client)
    const providerKey = 'sk-SUPER-SECRET-VALUE-zq81'
    const prov = await client.post(`/api/v1/tenants/${t.id}/providers`, { name: 'openai-main', type: 'OPENAI', apiKey: providerKey, defaultModel: 'gpt-x' })
    expect(prov.statusCode, prov.body).toBe(201)
    const keyRes = await client.post(`/api/v1/tenants/${t.id}/api-keys`, { name: 'dump-key', scopes: ['AGENT_READ'], expiresInDays: 1 })
    expect(keyRes.statusCode, keyRes.body).toBe(201)
    const apiKey = keyRes.json().data.key
    const sessionToken = client.cookies.get('fo_session')!

    const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
    await db.connect()
    const tables = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`)).rows.map((r) => r.tablename)
    let dump = ''
    for (const tbl of tables) dump += JSON.stringify((await db.query(`SELECT * FROM "${tbl}"`)).rows)
    await db.end()
    expect(dump).toContain(email) // sanity: the dump is real
    for (const secret of ['unique-pass-phrase-zz91', providerKey, apiKey, sessionToken]) expect(dump).not.toContain(secret)
  })
})

describe('HTTP hardening', () => {
  it('error responses are uniform and never leak internals', async () => {
    const r = await owner.client.get(T('/agents/not-a-uuid'))
    expect(r.statusCode).toBe(400)
    expect(r.json().error).toMatchObject({ code: 'VALIDATION_ERROR', requestId: expect.any(String) })
    expect(r.body).not.toMatch(/prisma|stack|at .*\.ts/i)
    const nf = await owner.client.get('/api/v1/does-not-exist')
    expect(nf.json().error.code).toBe('NOT_FOUND')
    expect(nf.headers['x-request-id']).toBeTruthy()
  })

  it('echoes well-formed correlation ids and replaces malformed ones', async () => {
    const app = await getApp()
    expect((await app.inject({ url: '/health/live', headers: { 'x-request-id': 'trace-abc-123456' } })).headers['x-request-id']).toBe('trace-abc-123456')
    expect((await app.inject({ url: '/health/live', headers: { 'x-request-id': 'bad id\n<script>' } })).headers['x-request-id']).not.toContain('<')
  })

  it('rejects oversized and malformed bodies', async () => {
    const big = await owner.client.post(T('/connectors'), { name: 'x'.repeat(ENV.BODY_LIMIT_BYTES + 10) })
    expect(big.statusCode).toBe(413)
    const app = await getApp()
    const bad = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: '{"email":', headers: { 'content-type': 'application/json' } })
    expect(bad.statusCode).toBe(400)
  })

  it('does not grant CORS to unknown origins', async () => {
    const app = await getApp()
    const ok = await app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login', headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'POST' } })
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000')
    const evil = await app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } })
    expect(evil.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('rate-limits authentication endpoints per IP', async () => {
    const prev = ENV.RATE_LIMIT_AUTH_PER_MIN
    ;(ENV as { RATE_LIMIT_AUTH_PER_MIN: number }).RATE_LIMIT_AUTH_PER_MIN = 3
    const app = await buildApp()
    try {
      const codes: number[] = []
      for (let i = 0; i < 5; i++) codes.push((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'rl@example.test', password: 'whatever-123' }, remoteAddress: '198.51.100.7' })).statusCode)
      expect(codes.slice(0, 3)).toEqual([401, 401, 401])
      expect(codes.slice(3)).toEqual([429, 429])
      // Another IP is unaffected.
      expect((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'rl@example.test', password: 'whatever-123' }, remoteAddress: '198.51.100.8' })).statusCode).toBe(401)
    } finally {
      ;(ENV as { RATE_LIMIT_AUTH_PER_MIN: number }).RATE_LIMIT_AUTH_PER_MIN = prev
      await app.close()
    }
  })

  it('caps the per-tenant job queue (queue flooding)', async () => {
    const { enqueue } = await import('../../src/infrastructure/queue/job-queue')
    const prev = ENV.MAX_QUEUED_JOBS_PER_TENANT
    ;(ENV as { MAX_QUEUED_JOBS_PER_TENANT: number }).MAX_QUEUED_JOBS_PER_TENANT = 2
    try {
      const t = await createTenant(owner.client)
      await enqueue({ tenantId: t.id, type: 'tenant.maintenance', payload: {}, runAt: new Date(Date.now() + 3600_000) })
      await enqueue({ tenantId: t.id, type: 'tenant.maintenance', payload: {}, runAt: new Date(Date.now() + 3600_000) })
      await expect(enqueue({ tenantId: t.id, type: 'tenant.maintenance', payload: {} })).rejects.toMatchObject({ code: 'QUEUE_FULL' })
    } finally {
      ;(ENV as { MAX_QUEUED_JOBS_PER_TENANT: number }).MAX_QUEUED_JOBS_PER_TENANT = prev
    }
  })
})

describe('health, metrics and observability', () => {
  it('exposes liveness/readiness publicly and metrics only with a token', async () => {
    const app = await getApp()
    expect((await app.inject({ url: '/health/live' })).json()).toEqual({ status: 'ok' })
    expect((await app.inject({ url: '/health/ready' })).json().checks.database.ok).toBe(true)
    expect((await app.inject({ url: '/metrics' })).statusCode).toBe(401)
    const m = await app.inject({ url: '/metrics', headers: { authorization: `Bearer ${ENV.METRICS_TOKEN}` } })
    expect(m.statusCode).toBe(200)
    expect(m.body).toContain('http_requests_total')
    expect(m.body).toContain('security_events_total')
  })

  it('tenant system health reports real dependency and queue state', async () => {
    const h = (await owner.client.get(T('/system/health'))).json().data
    expect(h.dependencies.database.ok).toBe(true)
    expect(h.dependencies.redis).toMatchObject({ configured: false })
    expect(h.workers.alive).toBe(0) // no worker process running in tests — reported, not faked
    expect(h.status).toBe('degraded')
  })
})

describe('notifications', () => {
  it('are private to their recipient', async () => {
    const a = await signup()
    const n = await prisma.notification.create({ data: { userId: a.user.id, type: 'test', title: 'hello' } })
    const b = await signup()
    expect((await b.client.post(`/api/v1/notifications/${n.id}/read`)).statusCode).toBe(404)
    expect((await b.client.get('/api/v1/notifications')).json().data).toHaveLength(0)
    expect((await a.client.post(`/api/v1/notifications/${n.id}/read`)).statusCode).toBe(200)
    expect((await a.client.get('/api/v1/notifications')).json().meta.unread).toBe(0)
  })
})

describe('sanity', () => {
  it('the legitimate user can still sign in after all of the above', async () => {
    expect((await new Client().post('/api/v1/auth/login', { email: owner.email, password: STRONG_PASSWORD })).statusCode).toBe(200)
  })
})
