import { createServer, type IncomingMessage, type Server } from 'node:http'
import { randomBytes, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance, LightMyRequestResponse } from 'fastify'
import { buildApp } from '../../src/app'
import { prisma } from '../../src/infrastructure/database/client'
import { sentMail } from '../../src/infrastructure/email/mailer'
import { createWorker } from '../../src/bootstrap/register-workers'
import { canonicalString } from '../../src/infrastructure/crypto/connector-signature'

let appPromise: Promise<FastifyInstance> | null = null
export function getApp() {
  appPromise ??= buildApp().then(async (a) => {
    await a.ready()
    return a
  })
  return appPromise
}

export async function closeApp() {
  if (appPromise) await (await appPromise).close()
  appPromise = null
}

export const uniq = (p = 'u') => `${p}${randomBytes(4).toString('hex')}`
export const STRONG_PASSWORD = 'correct-horse-battery-staple-42'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Browser-like client: keeps the session + CSRF cookies and sends X-CSRF-Token. */
export class Client {
  cookies = new Map<string, string>()
  bearer: string | null = null
  csrf = true
  constructor(public ip = `10.${rand()}.${rand()}.${rand()}`) {}

  async req(method: Method, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<LightMyRequestResponse & { body: string; json: <T = any>() => T }> {
    const app = await getApp()
    const h: Record<string, string> = { ...headers }
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    if (this.csrf && this.cookies.has('fo_csrf') && method !== 'GET') h['x-csrf-token'] = this.cookies.get('fo_csrf')!
    if (this.bearer) h.authorization = `Bearer ${this.bearer}`
    const res = await app.inject({ method, url, payload: body as never, headers: h, remoteAddress: this.ip })
    for (const c of res.cookies as { name: string; value: string; maxAge?: number }[]) {
      if (c.value === '' || c.maxAge === 0) this.cookies.delete(c.name)
      else this.cookies.set(c.name, c.value)
    }
    return res as never
  }
  get = (url: string, headers?: Record<string, string>) => this.req('GET', url, undefined, headers)
  post = (url: string, body?: unknown, headers?: Record<string, string>) => this.req('POST', url, body ?? {}, headers)
  patch = (url: string, body?: unknown) => this.req('PATCH', url, body ?? {})
  put = (url: string, body?: unknown) => this.req('PUT', url, body ?? {})
  delete = (url: string) => this.req('DELETE', url)
}

const rand = () => Math.floor(Math.random() * 250) + 1

export async function signup(opts: { email?: string; password?: string; displayName?: string } = {}) {
  const email = opts.email ?? `${uniq('user')}@example.test`
  const password = opts.password ?? STRONG_PASSWORD
  const c = new Client()
  const r = await c.post('/api/v1/auth/register', { email, password, displayName: opts.displayName ?? 'Test User' })
  if (r.statusCode !== 202) throw new Error(`register failed: ${r.statusCode} ${r.body}`)
  const l = await c.post('/api/v1/auth/login', { email, password })
  if (l.statusCode !== 200) throw new Error(`login failed: ${l.statusCode} ${l.body}`)
  const user = await prisma.user.findUniqueOrThrow({ where: { emailNormalized: email } })
  return { client: c, email, password, user }
}

export async function createTenant(c: Client, name = `Tenant ${uniq('')}`) {
  const r = await c.post('/api/v1/tenants', { name })
  if (r.statusCode !== 201) throw new Error(`tenant create failed: ${r.statusCode} ${r.body}`)
  return r.json().data as { id: string; slug: string; name: string }
}

export async function roleId(tenantId: string, key: string) {
  return (await prisma.tenantRole.findUniqueOrThrow({ where: { tenantId_key: { tenantId, key } } })).id
}

/** Add an existing user to a tenant through the real invitation flow. */
export async function addMember(owner: Client, tenantId: string, roleKey: string, member?: Awaited<ReturnType<typeof signup>>) {
  const m = member ?? (await signup())
  const inv = await owner.post(`/api/v1/tenants/${tenantId}/invitations`, { email: m.email, roleId: await roleId(tenantId, roleKey) })
  if (inv.statusCode !== 201) throw new Error(`invite failed ${inv.statusCode} ${inv.body}`)
  const token = lastTokenFor(m.email, '/invitations/accept')
  const acc = await m.client.post('/api/v1/invitations/accept', { token })
  if (acc.statusCode !== 200) throw new Error(`accept failed ${acc.statusCode} ${acc.body}`)
  return m
}

export function lastTokenFor(email: string, path: string): string {
  const mail = [...sentMail()].reverse().find((m) => m.to === email && m.text.includes(path))
  if (!mail) throw new Error(`no mail for ${email} containing ${path}`)
  const url = mail.text.match(/https?:\/\/\S+/)![0]
  return new URL(url).searchParams.get('token')!
}

export async function drainJobs() {
  const w = createWorker()
  await w.drain()
}

// ------------------------------------------------------------ mock provider

export type MockMode = 'ok' | 'unauthorized' | 'server_error_once' | 'server_error' | 'slow'

/**
 * Real HTTP server speaking the OpenAI-compatible API, so tests exercise the
 * actual adapter, timeouts and error mapping — no module mocking.
 */
export async function startMockProvider() {
  const state = { mode: 'ok' as MockMode, calls: [] as { path: string; auth?: string; body: any }[], failedOnce: false }
  const server: Server = createServer(async (req: IncomingMessage, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : null
    state.calls.push({ path: req.url ?? '', auth: req.headers.authorization, body })
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    if (state.mode === 'unauthorized') return send(401, { error: { message: 'Incorrect API key provided' } })
    if (state.mode === 'server_error' || (state.mode === 'server_error_once' && !state.failedOnce)) {
      state.failedOnce = true
      return send(500, { error: { message: 'upstream exploded' } })
    }
    if (state.mode === 'slow') await new Promise((r) => setTimeout(r, 3000))
    if (req.url?.endsWith('/models')) return send(200, { data: [{ id: 'mock-small' }, { id: 'mock-large' }] })
    const last = body?.messages?.at(-1)?.content ?? ''
    return send(200, {
      choices: [{ message: { role: 'assistant', content: `ECHO: ${String(last).slice(0, 200)}` }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 11, completion_tokens: 7 },
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/v1`,
    state,
    setMode(m: MockMode) {
      state.mode = m
      state.failedOnce = false
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  }
}

// --------------------------------------------------------- fake connector

/** Test double for the future Edge Connector: only signs requests the way the spec requires. */
export class ConnectorSim {
  connectorId = ''
  privateKey: KeyObject
  publicKeyPem: string
  constructor(public ip = `203.0.${rand()}.${rand()}`) {
    const kp = generateKeyPairSync('ed25519')
    this.privateKey = kp.privateKey
    this.publicKeyPem = kp.publicKey.export({ format: 'pem', type: 'spki' }).toString()
  }
  async register(enrollmentToken: string) {
    const app = await getApp()
    const res = await app.inject({ method: 'POST', url: '/api/v1/connector/register', payload: { enrollmentToken, publicKey: this.publicKeyPem, hostname: 'edge-01', version: '0.0.0-test', os: 'linux', arch: 'x64', capabilities: ['llm.local'] }, remoteAddress: this.ip })
    if (res.statusCode === 201) this.connectorId = res.json().data.connectorId
    return res
  }
  headers(method: string, path: string, body: string, o: { ts?: number; nonce?: string; key?: KeyObject; id?: string } = {}) {
    const ts = String(o.ts ?? Math.floor(Date.now() / 1000))
    const nonce = o.nonce ?? randomBytes(16).toString('hex')
    const sig = sign(null, Buffer.from(canonicalString(method, path, ts, nonce, body)), o.key ?? this.privateKey).toString('base64')
    return { 'x-forgeops-connector-id': o.id ?? this.connectorId, 'x-forgeops-timestamp': ts, 'x-forgeops-nonce': nonce, 'x-forgeops-signature': sig, 'content-type': 'application/json' }
  }
  async call(method: 'GET' | 'POST', path: string, body?: unknown, o: Parameters<ConnectorSim['headers']>[3] = {}) {
    const app = await getApp()
    const raw = body === undefined ? '' : JSON.stringify(body)
    const url = `/api/v1/connector${path}`
    const headers = this.headers(method, url, raw, o)
    if (method === 'GET') delete (headers as Record<string, string>)['content-type']
    return app.inject({ method, url, payload: raw || undefined, headers, remoteAddress: this.ip })
  }
}
