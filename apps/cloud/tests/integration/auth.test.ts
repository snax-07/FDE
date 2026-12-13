import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../src/infrastructure/database/client'
import { sentMail } from '../../src/infrastructure/email/mailer'
import ENV from '../../src/config/env'
import { Client, closeApp, lastTokenFor, signup, STRONG_PASSWORD, uniq } from '../helpers/harness'

afterAll(closeApp)

describe('registration', () => {
  it('creates a USER (never an admin), sends verification and does not log in automatically', async () => {
    const c = new Client()
    const email = `${uniq('reg')}@example.test`
    const r = await c.post('/api/v1/auth/register', { email, password: STRONG_PASSWORD, displayName: 'Reg' })
    expect(r.statusCode).toBe(202)
    expect(r.cookies).toHaveLength(0)
    const u = await prisma.user.findUniqueOrThrow({ where: { emailNormalized: email } })
    expect(u.platformRole).toBe('USER')
    expect(u.emailNormalized).toBe(email)
    expect(u.passwordHash).not.toContain(STRONG_PASSWORD)
    expect(u.emailVerifiedAt).toBeNull()
    const token = lastTokenFor(email, '/verify-email')
    expect((await c.post('/api/v1/auth/verify-email', { token })).statusCode).toBe(200)
    expect((await c.post('/api/v1/auth/verify-email', { token })).statusCode).toBe(400) // single use
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerifiedAt).not.toBeNull()
  })

  it('does not reveal whether an email is already registered', async () => {
    const { email } = await signup()
    const c = new Client()
    const r = await c.post('/api/v1/auth/register', { email, password: 'another-strong-passphrase-9', displayName: 'X' })
    expect(r.statusCode).toBe(202)
    expect(r.json()).toEqual((await c.post('/api/v1/auth/register', { email: `${uniq()}@example.test`, password: STRONG_PASSWORD, displayName: 'Y' })).json())
    expect(await prisma.user.count({ where: { emailNormalized: email } })).toBe(1)
  })

  it('ignores client attempts to choose a privileged role', async () => {
    const email = `${uniq()}@example.test`
    await new Client().post('/api/v1/auth/register', { email, password: STRONG_PASSWORD, displayName: 'Z', platformRole: 'PLATFORM_ADMIN' })
    expect((await prisma.user.findUniqueOrThrow({ where: { emailNormalized: email } })).platformRole).toBe('USER')
  })

  it('enforces the password policy', async () => {
    const c = new Client()
    expect((await c.post('/api/v1/auth/register', { email: `${uniq()}@example.test`, password: 'short', displayName: 'a' })).statusCode).toBe(400)
    const weak = await c.post('/api/v1/auth/register', { email: `${uniq()}@example.test`, password: 'password1234', displayName: 'a' })
    expect(weak.statusCode).toBe(422)
    expect(weak.json().error.code).toBe('WEAK_PASSWORD')
  })
})

describe('login and sessions', () => {
  it('issues an HttpOnly session cookie and a CSRF cookie; the token never appears in the body', async () => {
    const { email } = await signup()
    const c = new Client()
    const r = await c.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD })
    expect(r.statusCode).toBe(200)
    const session = (r.cookies as any[]).find((x) => x.name === 'fo_session')
    expect(session.httpOnly).toBe(true)
    expect(session.sameSite).toBe('Lax')
    expect(r.body).not.toContain(session.value)
    const me = await c.get('/api/v1/auth/me')
    expect(me.statusCode).toBe(200)
    expect(me.json().data.user.email).toBe(email)
    const stored = await prisma.session.findFirstOrThrow({ where: { user: { emailNormalized: email } }, orderBy: { createdAt: 'desc' } })
    expect(stored.tokenHash).not.toBe(session.value)
  })

  it('returns the same error for unknown users and wrong passwords', async () => {
    const { email } = await signup()
    const a = await new Client().post('/api/v1/auth/login', { email, password: 'wrong-password-123456' })
    const b = await new Client().post('/api/v1/auth/login', { email: `${uniq()}@example.test`, password: 'wrong-password-123456' })
    expect(a.statusCode).toBe(401)
    expect(b.statusCode).toBe(401)
    expect(a.json().error.message).toBe(b.json().error.message)
  })

  it('locks the account after repeated failures without disclosing the lock', async () => {
    const { email } = await signup()
    const c = new Client()
    for (let i = 0; i < ENV.LOGIN_MAX_FAILURES; i++) expect((await c.post('/api/v1/auth/login', { email, password: `bad-password-${i}-xyz` })).statusCode).toBe(401)
    const locked = await c.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD })
    expect(locked.statusCode).toBe(401)
    expect(locked.json().error.message).toBe('Invalid email or password')
    expect(sentMail().some((m) => m.to === email && /locked/i.test(m.subject))).toBe(true)
    const attempts = await prisma.loginAttempt.findMany({ where: { emailNormalized: email } })
    expect(attempts.some((a) => a.reason === 'locked')).toBe(true)
    expect(await prisma.auditLog.count({ where: { action: 'auth.account.locked', actorId: (await prisma.user.findUniqueOrThrow({ where: { emailNormalized: email } })).id } })).toBe(1)
  })

  it('throttles an IP that fails across many accounts (credential stuffing)', async () => {
    const c = new Client()
    let last = 0
    for (let i = 0; i < 31; i++) last = (await c.post('/api/v1/auth/login', { email: `${uniq('stuff')}@example.test`, password: 'guess-password-123' })).statusCode
    expect(last).toBe(429)
  })

  it('logout revokes the session server-side', async () => {
    const { client } = await signup()
    const cookie = client.cookies.get('fo_session')!
    expect((await client.post('/api/v1/auth/logout')).statusCode).toBe(200)
    const replay = new Client()
    replay.cookies.set('fo_session', cookie)
    expect((await replay.get('/api/v1/auth/me')).statusCode).toBe(401)
  })

  it('rejects expired, idle-expired and garbage sessions', async () => {
    const { client, user } = await signup()
    await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await client.get('/api/v1/auth/me')).statusCode).toBe(401)

    const s2 = await signup()
    await prisma.session.updateMany({ where: { userId: s2.user.id }, data: { idleExpiresAt: new Date(Date.now() - 1000) } })
    expect((await s2.client.get('/api/v1/auth/me')).statusCode).toBe(401)

    const g = new Client()
    g.cookies.set('fo_session', 'x'.repeat(43))
    expect((await g.get('/api/v1/auth/me')).statusCode).toBe(401)
    g.cookies.clear()
    expect((await g.get('/api/v1/auth/me', { authorization: 'Bearer not-a-real-token-value-at-all' })).statusCode).toBe(401)
    expect((await g.get('/api/v1/auth/me', { authorization: 'Basic abc' })).statusCode).toBe(401)
  })

  it('supports bearer-token mode for programmatic clients (no CSRF needed)', async () => {
    const { email } = await signup()
    const c = new Client()
    const r = await c.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD, mode: 'token' })
    expect(r.cookies).toHaveLength(0)
    const api = new Client()
    api.bearer = r.json().data.accessToken
    expect((await api.get('/api/v1/auth/me')).statusCode).toBe(200)
    expect((await api.patch('/api/v1/account/profile', { displayName: 'Bot' })).statusCode).toBe(200)
  })
})

describe('CSRF and origin protection', () => {
  it('rejects cookie-authenticated writes without the CSRF token', async () => {
    const { client } = await signup()
    client.csrf = false
    const r = await client.patch('/api/v1/account/profile', { displayName: 'Mallory' })
    expect(r.statusCode).toBe(403)
    expect(r.json().error.message).toMatch(/CSRF/)
  })
  it('rejects a CSRF token from another session', async () => {
    const a = await signup()
    const b = await signup()
    a.client.cookies.set('fo_csrf', b.client.cookies.get('fo_csrf')!)
    expect((await a.client.patch('/api/v1/account/profile', { displayName: 'x' })).statusCode).toBe(403)
  })
  it('rejects cross-origin writes', async () => {
    const { client } = await signup()
    const r = await client.req('PATCH', '/api/v1/account/profile', { displayName: 'x' }, { origin: 'https://evil.example' })
    expect(r.statusCode).toBe(403)
  })
})

describe('password flows', () => {
  it('reset: single-use, revokes all sessions, generic response for unknown emails', async () => {
    const { email, client } = await signup()
    const anon = new Client()
    expect((await anon.post('/api/v1/auth/password/forgot', { email: `${uniq()}@example.test` })).statusCode).toBe(202)
    expect((await anon.post('/api/v1/auth/password/forgot', { email })).statusCode).toBe(202)
    const token = lastTokenFor(email, '/reset-password')
    const newPw = 'brand-new-passphrase-77'
    expect((await anon.post('/api/v1/auth/password/reset', { token, password: newPw })).statusCode).toBe(200)
    expect((await anon.post('/api/v1/auth/password/reset', { token, password: 'yet-another-passphrase-88' })).statusCode).toBe(400)
    expect((await client.get('/api/v1/auth/me')).statusCode).toBe(401)
    expect((await new Client().post('/api/v1/auth/login', { email, password: newPw })).statusCode).toBe(200)
  })

  it('reset tokens expire', async () => {
    const { email } = await signup()
    await new Client().post('/api/v1/auth/password/forgot', { email })
    const token = lastTokenFor(email, '/reset-password')
    await prisma.passwordResetToken.updateMany({ where: { user: { emailNormalized: email } }, data: { expiresAt: new Date(Date.now() - 1) } })
    expect((await new Client().post('/api/v1/auth/password/reset', { token, password: 'brand-new-passphrase-77' })).statusCode).toBe(400)
  })

  it('change: requires the current password and revokes other sessions only', async () => {
    const { email, client } = await signup()
    const other = new Client()
    await other.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD })
    expect((await client.post('/api/v1/auth/password/change', { currentPassword: 'wrong-one-1234', newPassword: 'fresh-passphrase-555' })).statusCode).toBe(400)
    expect((await client.post('/api/v1/auth/password/change', { currentPassword: STRONG_PASSWORD, newPassword: 'fresh-passphrase-555' })).statusCode).toBe(200)
    expect((await client.get('/api/v1/auth/me')).statusCode).toBe(200)
    expect((await other.get('/api/v1/auth/me')).statusCode).toBe(401)
  })
})

describe('account sessions', () => {
  it('lists and revokes own sessions but not other users\' sessions', async () => {
    const a = await signup()
    const second = new Client()
    await second.post('/api/v1/auth/login', { email: a.email, password: STRONG_PASSWORD })
    const list = (await a.client.get('/api/v1/account/sessions')).json().data
    expect(list).toHaveLength(2)
    expect(list.filter((s: any) => s.current)).toHaveLength(1)
    const otherId = list.find((s: any) => !s.current).id

    const b = await signup()
    expect((await b.client.delete(`/api/v1/account/sessions/${otherId}`)).statusCode).toBe(404)
    expect((await a.client.delete(`/api/v1/account/sessions/${otherId}`)).statusCode).toBe(200)
    expect((await second.get('/api/v1/auth/me')).statusCode).toBe(401)
  })
})
