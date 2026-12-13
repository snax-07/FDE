import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../src/infrastructure/database/client'
import ENV from '../../src/config/env'
import { addMember, Client, closeApp, createTenant, lastTokenFor, roleId, signup, STRONG_PASSWORD, uniq } from '../helpers/harness'

afterAll(closeApp)

describe('tenant creation', () => {
  it('seeds system roles and makes the creator the owner', async () => {
    const { client, user } = await signup()
    const t = await createTenant(client, 'Acme Ops')
    expect(t.slug).toMatch(/^acme-ops/)
    const roles = await prisma.tenantRole.findMany({ where: { tenantId: t.id }, orderBy: { key: 'asc' } })
    expect(roles.map((r) => r.key)).toEqual(['ADMIN', 'MEMBER', 'OWNER', 'READ_ONLY'])
    const m = await prisma.tenantMembership.findUniqueOrThrow({ where: { tenantId_userId: { tenantId: t.id, userId: user.id } }, include: { role: true } })
    expect(m.role.key).toBe('OWNER')
    const me = (await client.get('/api/v1/auth/me')).json().data
    expect(me.memberships.map((x: any) => x.tenant.id)).toContain(t.id)
    expect(await prisma.auditLog.count({ where: { tenantId: t.id, action: 'tenant.created' } })).toBe(1)
  })

  it('a user can belong to several tenants and list them', async () => {
    const { client } = await signup()
    const a = await createTenant(client)
    const b = await createTenant(client)
    const list = (await client.get('/api/v1/tenants')).json().data
    expect(list.map((t: any) => t.id).sort()).toEqual([a.id, b.id].sort())
  })

  it('restricted policy blocks creation with a clear, non-escalating message (no admin contact)', async () => {
    const { client } = await signup()
    const prev = ENV.TENANT_CREATION_POLICY
    ;(ENV as { TENANT_CREATION_POLICY: string }).TENANT_CREATION_POLICY = 'restricted'
    try {
      expect((await client.get('/api/v1/auth/me')).json().data.canCreateTenants).toBe(false)
      const r = await client.post('/api/v1/tenants', { name: 'Nope Inc' })
      expect(r.statusCode).toBe(403)
      expect(r.json().error.message).toMatch(/invite/i)
      expect(await prisma.notification.count({ where: { type: { contains: 'tenant' } } })).toBe(0)
    } finally {
      ;(ENV as { TENANT_CREATION_POLICY: string }).TENANT_CREATION_POLICY = prev
    }
  })
})

describe('cross-tenant isolation', () => {
  it('non-members get 404 for every tenant-scoped route, including by guessed ids', async () => {
    const alice = await signup()
    const bob = await signup()
    const ta = await createTenant(alice.client)
    const tb = await createTenant(bob.client)

    for (const path of ['', '/overview', '/members', '/agents', '/runs', '/providers', '/connectors', '/api-keys', '/audit-logs', '/jobs', '/workflows', '/settings', '/system/health']) {
      const r = await bob.client.get(`/api/v1/tenants/${ta.id}${path}`)
      expect(r.statusCode, path).toBe(404)
    }
    // Bob cannot create in Alice's tenant either.
    expect((await bob.client.post(`/api/v1/tenants/${ta.id}/connectors`, { name: 'sneaky' })).statusCode).toBe(404)

    // A resource id from tenant A addressed through tenant B's path is not found.
    const conn = (await alice.client.post(`/api/v1/tenants/${ta.id}/connectors`, { name: 'edge-a' })).json().data.connector
    expect((await bob.client.get(`/api/v1/tenants/${tb.id}/connectors/${conn.id}`)).statusCode).toBe(404)
    expect((await bob.client.post(`/api/v1/tenants/${tb.id}/connectors/${conn.id}/revoke`)).statusCode).toBe(404)
    expect((await prisma.edgeConnector.findUniqueOrThrow({ where: { id: conn.id } })).status).toBe('PENDING')

    // Denials are counted and the existence of tenant A is not confirmed.
    expect((await bob.client.get(`/api/v1/tenants/${ta.id}`)).json().error.message).toBe('Tenant not found')
    expect((await bob.client.get(`/api/v1/tenants/00000000-0000-4000-8000-000000000000`)).json().error.message).toBe('Tenant not found')
  })

  it('archived tenants are inaccessible except for restore', async () => {
    const { client } = await signup()
    const t = await createTenant(client)
    expect((await client.post(`/api/v1/tenants/${t.id}/archive`, { confirmSlug: 'wrong' })).statusCode).toBe(422)
    expect((await client.post(`/api/v1/tenants/${t.id}/archive`, { confirmSlug: t.slug })).statusCode).toBe(200)
    expect((await client.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(404)
    expect((await client.get(`/api/v1/tenants/${t.id}`)).json().data.status).toBe('ARCHIVED')
    expect((await client.post(`/api/v1/tenants/${t.id}/restore`)).statusCode).toBe(200)
    expect((await client.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(200)
  })
})

describe('invitations', () => {
  it('invites, previews and accepts; rejects acceptance by a different email', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const invitee = await signup()
    const res = await owner.client.post(`/api/v1/tenants/${t.id}/invitations`, { email: invitee.email, roleId: await roleId(t.id, 'MEMBER') })
    expect(res.statusCode).toBe(201)
    const stored = await prisma.tenantInvitation.findFirstOrThrow({ where: { tenantId: t.id, emailNormalized: invitee.email } })
    const token = lastTokenFor(invitee.email, '/invitations/accept')
    expect(stored.tokenHash).not.toBe(token)

    const preview = await new Client().post('/api/v1/invitations/preview', { token })
    expect(preview.json().data.tenant.name).toBe(t.name)

    const stranger = await signup()
    expect((await stranger.client.post('/api/v1/invitations/accept', { token })).statusCode).toBe(403)

    // Invitee sees an in-app notification and the pending invite.
    expect((await invitee.client.get('/api/v1/notifications')).json().data.some((n: any) => n.type === 'invitation.created')).toBe(true)
    expect((await invitee.client.get('/api/v1/invitations')).json().data).toHaveLength(1)

    const acc = await invitee.client.post('/api/v1/invitations/accept', { token })
    expect(acc.statusCode).toBe(200)
    expect((await invitee.client.get(`/api/v1/tenants/${t.id}`)).statusCode).toBe(200)
    expect((await invitee.client.post('/api/v1/invitations/accept', { token })).statusCode).toBe(400)
  })

  it('a new user can register directly from an invitation (email verified by the invite)', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const email = `${uniq('new')}@example.test`
    await owner.client.post(`/api/v1/tenants/${t.id}/invitations`, { email, roleId: await roleId(t.id, 'READ_ONLY') })
    const token = lastTokenFor(email, '/invitations/accept')
    const c = new Client()
    expect((await c.post('/api/v1/auth/register', { email, password: STRONG_PASSWORD, displayName: 'New', invitationToken: token })).statusCode).toBe(202)
    await c.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD })
    const me = (await c.get('/api/v1/auth/me')).json().data
    expect(me.user.emailVerified).toBe(true)
    expect(me.memberships[0].role.key).toBe('READ_ONLY')
  })

  it('expired invitations cannot be accepted', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const inv = await signup()
    await owner.client.post(`/api/v1/tenants/${t.id}/invitations`, { email: inv.email, roleId: await roleId(t.id, 'MEMBER') })
    const token = lastTokenFor(inv.email, '/invitations/accept')
    await prisma.tenantInvitation.updateMany({ where: { tenantId: t.id }, data: { expiresAt: new Date(Date.now() - 1) } })
    expect((await inv.client.post('/api/v1/invitations/accept', { token })).statusCode).toBe(400)
  })
})

describe('role-based access control', () => {
  it('read-only members can read but every write is rejected server-side and audited', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const ro = await addMember(owner.client, t.id, 'READ_ONLY')
    expect((await ro.client.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(200)
    for (const [method, path, body] of [
      ['POST', '/connectors', { name: 'x' }],
      ['POST', '/api-keys', { name: 'k', scopes: ['AGENT_READ'], expiresInDays: 1 }],
      ['PUT', '/settings', { 'runs.maxConcurrent': 3 }],
      ['POST', '/invitations', { email: 'a@b.test', roleId: await roleId(t.id, 'MEMBER') }],
      ['PATCH', '', { name: 'Hacked' }],
      ['GET', '/audit-logs', undefined],
    ] as const) {
      const r = await ro.client.req(method, `/api/v1/tenants/${t.id}${path}`, body)
      expect(r.statusCode, `${method} ${path}`).toBe(403)
    }
    expect(await prisma.auditLog.count({ where: { tenantId: t.id, action: 'authz.denied', actorId: ro.user.id } })).toBeGreaterThanOrEqual(6)
  })

  it('prevents privilege escalation through role changes', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const admin = await addMember(owner.client, t.id, 'ADMIN')
    const member = await addMember(owner.client, t.id, 'MEMBER')
    const members = (await owner.client.get(`/api/v1/tenants/${t.id}/members`)).json().data
    const mid = (uid: string) => members.find((m: any) => m.user.id === uid).id
    const ownerRole = await roleId(t.id, 'OWNER')

    // Admin cannot make anyone (including themselves) an owner.
    expect((await admin.client.patch(`/api/v1/tenants/${t.id}/members/${mid(member.user.id)}`, { roleId: ownerRole })).statusCode).toBe(403)
    expect((await admin.client.patch(`/api/v1/tenants/${t.id}/members/${mid(admin.user.id)}`, { roleId: ownerRole })).statusCode).toBe(403)
    // Admin cannot demote the owner.
    expect((await admin.client.patch(`/api/v1/tenants/${t.id}/members/${mid(owner.user.id)}`, { roleId: await roleId(t.id, 'MEMBER') })).statusCode).toBe(403)
    // Member cannot change roles at all.
    expect((await member.client.patch(`/api/v1/tenants/${t.id}/members/${mid(admin.user.id)}`, { roleId: await roleId(t.id, 'READ_ONLY') })).statusCode).toBe(403)
    // Admin cannot create a custom role with TENANT_DELETE or permissions it lacks.
    expect((await admin.client.post(`/api/v1/tenants/${t.id}/roles`, { name: 'Sneaky', permissions: ['TENANT_DELETE'] })).statusCode).toBe(403)
    expect((await admin.client.post(`/api/v1/tenants/${t.id}/roles`, { name: 'Sneaky', permissions: ['SECRET_VALUE_REVEAL'] })).statusCode).toBe(403)
    // Owner can promote; role change notifies the affected user.
    expect((await owner.client.patch(`/api/v1/tenants/${t.id}/members/${mid(member.user.id)}`, { roleId: await roleId(t.id, 'ADMIN') })).statusCode).toBe(200)
    expect((await member.client.get('/api/v1/notifications')).json().data.some((n: any) => n.type === 'membership.role_changed')).toBe(true)
  })

  it('keeps at least one owner', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const members = (await owner.client.get(`/api/v1/tenants/${t.id}/members`)).json().data
    const r = await owner.client.delete(`/api/v1/tenants/${t.id}/members/${members[0].id}`)
    expect(r.statusCode).toBe(422)
    expect(r.json().error.code).toBe('LAST_OWNER')
  })

  it('custom roles grant exactly their permissions', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const role = (await owner.client.post(`/api/v1/tenants/${t.id}/roles`, { name: 'Auditor', permissions: ['TENANT_READ', 'AUDIT_READ'] })).json().data
    const m = await signup()
    await owner.client.post(`/api/v1/tenants/${t.id}/invitations`, { email: m.email, roleId: role.id })
    await m.client.post('/api/v1/invitations/accept', { token: lastTokenFor(m.email, '/invitations/accept') })
    expect((await m.client.get(`/api/v1/tenants/${t.id}/audit-logs`)).statusCode).toBe(200)
    expect((await m.client.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(403)
    expect((await owner.client.delete(`/api/v1/tenants/${t.id}/roles/${role.id}`)).statusCode).toBe(409)
  })

  it('removed members immediately lose access and their API keys stop working', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const admin = await addMember(owner.client, t.id, 'ADMIN')
    const key = (await admin.client.post(`/api/v1/tenants/${t.id}/api-keys`, { name: 'ci', scopes: ['AGENT_READ'], expiresInDays: 7 })).json().data.key
    const api = new Client()
    api.bearer = key
    expect((await api.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(200)

    const members = (await owner.client.get(`/api/v1/tenants/${t.id}/members`)).json().data
    const target = members.find((m: any) => m.user.id === admin.user.id)
    expect((await owner.client.delete(`/api/v1/tenants/${t.id}/members/${target.id}`)).statusCode).toBe(204)
    expect((await admin.client.get(`/api/v1/tenants/${t.id}`)).statusCode).toBe(404)
    expect((await api.get(`/api/v1/tenants/${t.id}/agents`)).statusCode).toBe(401)
  })

  it('a member can leave on their own', async () => {
    const owner = await signup()
    const t = await createTenant(owner.client)
    const m = await addMember(owner.client, t.id, 'MEMBER')
    const me = (await m.client.get(`/api/v1/tenants/${t.id}/members`)).json().data.find((x: any) => x.isYou)
    expect((await m.client.delete(`/api/v1/tenants/${t.id}/members/${me.id}`)).statusCode).toBe(204)
    expect((await m.client.get(`/api/v1/tenants/${t.id}`)).statusCode).toBe(404)
  })
})

describe('tenant settings', () => {
  it('validates keys and values', async () => {
    const { client } = await signup()
    const t = await createTenant(client)
    expect((await client.put(`/api/v1/tenants/${t.id}/settings`, { 'unknown.key': 1 })).statusCode).toBe(422)
    expect((await client.put(`/api/v1/tenants/${t.id}/settings`, { 'runs.maxConcurrent': 1000 })).statusCode).toBe(422)
    const ok = await client.put(`/api/v1/tenants/${t.id}/settings`, { 'runs.maxConcurrent': 3 })
    expect(ok.json().data['runs.maxConcurrent']).toMatchObject({ value: 3, overridden: true })
    const reset = await client.put(`/api/v1/tenants/${t.id}/settings`, { 'runs.maxConcurrent': null })
    expect(reset.json().data['runs.maxConcurrent'].overridden).toBe(false)
  })
})
