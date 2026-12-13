import { z } from 'zod'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { generateToken, sha256 } from '../../infrastructure/crypto/tokens'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../../domain/errors'
import { ALL_PERMISSIONS, isPermission, type Permission } from '../../domain/policies/permissions'
import { assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { sendMailSafely } from '../../infrastructure/email/mailer'
import { invitationTemplate } from '../../infrastructure/email/templates'
import { publish } from '../../events/publishers'
import { getSetting } from '../tenants/tenants.service'
import { pageArgs, pageMeta, type Pagination } from '../../http/validation'
import type { RequestMeta } from '../auth/auth.service'

// ------------------------------------------------------------------ helpers

async function roleWithPermissions(tenantId: string, roleId: string) {
  const role = await prisma.tenantRole.findFirst({
    where: { id: roleId, tenantId },
    include: { permissions: { where: { allowed: true }, select: { permission: true } } },
  })
  if (!role) throw notFound('Role')
  return { ...role, permissionSet: new Set(role.permissions.map((p) => p.permission)) }
}

function isOwnerCtx(ctx: TenantContext) {
  return ctx.actor.type === 'user' && ctx.actor.roleKey === 'OWNER'
}

/** Prevent privilege escalation: you can only hand out permissions you hold yourself. */
function assertCanGrant(ctx: TenantContext, role: { key: string; permissionSet: Set<Permission> }) {
  if (role.key === 'OWNER' && !isOwnerCtx(ctx)) throw forbidden('Only owners can grant the Owner role')
  for (const p of role.permissionSet) if (!ctx.permissions.has(p)) throw forbidden('You cannot grant a role with permissions you do not have')
}

async function ownerCount(tenantId: string) {
  return prisma.tenantMembership.count({ where: { tenantId, status: 'ACTIVE', role: { key: 'OWNER' } } })
}

// ------------------------------------------------------------------ members

export async function listMembers(ctx: TenantContext, p: Pagination) {
  const where = {
    tenantId: ctx.tenantId,
    status: 'ACTIVE' as const,
    ...(p.q ? { user: { OR: [{ email: { contains: p.q, mode: 'insensitive' as const } }, { displayName: { contains: p.q, mode: 'insensitive' as const } }] } } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.tenantMembership.findMany({
      where,
      orderBy: { joinedAt: 'asc' },
      ...pageArgs(p),
      include: { user: { select: { id: true, email: true, displayName: true, lastLoginAt: true } }, role: { select: { id: true, key: true, name: true } } },
    }),
    prisma.tenantMembership.count({ where }),
  ])
  return {
    data: rows.map((m) => ({ id: m.id, status: m.status, joinedAt: m.joinedAt, user: m.user, role: m.role, isYou: ctx.actor.type === 'user' && ctx.actor.userId === m.userId })),
    meta: pageMeta(p, total),
  }
}

export async function changeMemberRole(ctx: TenantContext, membershipId: string, roleId: string) {
  assertPermission(ctx, 'TENANT_MEMBER_UPDATE')
  const m = await prisma.tenantMembership.findFirst({ where: { id: membershipId, tenantId: ctx.tenantId, status: 'ACTIVE' }, include: { role: true, tenant: true } })
  if (!m) throw notFound('Member')
  if (ctx.actor.type === 'user' && ctx.actor.userId === m.userId) throw forbidden('You cannot change your own role')
  if (m.role.key === 'OWNER' && !isOwnerCtx(ctx)) throw forbidden('Only owners can change an owner\'s role')
  const target = await roleWithPermissions(ctx.tenantId, roleId)
  assertCanGrant(ctx, target)
  if (m.role.key === 'OWNER' && target.key !== 'OWNER' && (await ownerCount(ctx.tenantId)) <= 1) throw unprocessable('A tenant must keep at least one owner', 'LAST_OWNER')

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.tenantMembership.update({ where: { id: m.id }, data: { roleId: target.id } })
    await audit(fromCtx(ctx, 'member.role_changed', { entityType: 'TenantMembership', entityId: m.id, metadata: { userId: m.userId, from: m.role.key, to: target.key } }), tx)
    return u
  })
  await publish({ type: 'membership.role_changed', tenantId: ctx.tenantId, tenantName: m.tenant.name, userId: m.userId, roleName: target.name })
  return updated
}

export async function removeMember(ctx: TenantContext, membershipId: string) {
  const m = await prisma.tenantMembership.findFirst({ where: { id: membershipId, tenantId: ctx.tenantId, status: 'ACTIVE' }, include: { role: true, tenant: true } })
  if (!m) throw notFound('Member')
  const self = ctx.actor.type === 'user' && ctx.actor.userId === m.userId
  if (!self) assertPermission(ctx, 'TENANT_MEMBER_REMOVE')
  if (m.role.key === 'OWNER' && !self && !isOwnerCtx(ctx)) throw forbidden('Only owners can remove an owner')
  if (m.role.key === 'OWNER' && (await ownerCount(ctx.tenantId)) <= 1) throw unprocessable('The last owner cannot leave or be removed. Transfer ownership first.', 'LAST_OWNER')

  await prisma.$transaction(async (tx) => {
    await tx.tenantMembership.update({ where: { id: m.id }, data: { status: 'LEFT' } })
    // Keys created by the removed user stop working immediately.
    await tx.apiKey.updateMany({ where: { tenantId: ctx.tenantId, createdById: m.userId, revokedAt: null }, data: { revokedAt: new Date() } })
    await audit(fromCtx(ctx, self ? 'member.left' : 'member.removed', { entityType: 'TenantMembership', entityId: m.id, metadata: { userId: m.userId, role: m.role.key } }), tx)
  })
  if (!self) await publish({ type: 'membership.removed', tenantId: ctx.tenantId, tenantName: m.tenant.name, userId: m.userId })
}

// -------------------------------------------------------------- invitations

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  roleId: z.string().uuid(),
})

export async function createInvitation(ctx: TenantContext, input: z.infer<typeof createInvitationSchema>) {
  assertPermission(ctx, 'TENANT_MEMBER_INVITE')
  const role = await roleWithPermissions(ctx.tenantId, input.roleId)
  assertCanGrant(ctx, role)
  const existingMember = await prisma.tenantMembership.findFirst({
    where: { tenantId: ctx.tenantId, status: 'ACTIVE', user: { emailNormalized: input.email } },
    select: { id: true },
  })
  if (existingMember) throw conflict('That person is already a member', 'ALREADY_MEMBER')
  const pendingCount = await prisma.tenantInvitation.count({ where: { tenantId: ctx.tenantId, status: 'PENDING', expiresAt: { gt: new Date() } } })
  if (pendingCount >= 200) throw unprocessable('Too many pending invitations; revoke some first', 'INVITATION_QUOTA')

  const ttlDays = await getSetting(ctx.tenantId, 'invitations.ttlDays')
  const token = generateToken()
  const inviterId = ctx.actor.type === 'user' ? ctx.actor.userId : ctx.actor.type === 'api_key' ? ctx.actor.createdById : null
  if (!inviterId) throw forbidden()

  const { invitation, tenant, inviter } = await prisma.$transaction(async (tx) => {
    await tx.tenantInvitation.updateMany({
      where: { tenantId: ctx.tenantId, emailNormalized: input.email, status: 'PENDING' },
      data: { status: 'REVOKED', revokedAt: new Date() },
    })
    const invitation = await tx.tenantInvitation.create({
      data: {
        tenantId: ctx.tenantId,
        email: input.email,
        emailNormalized: input.email,
        roleId: role.id,
        tokenHash: sha256(token),
        invitedById: inviterId,
        expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
      },
    })
    await audit(fromCtx(ctx, 'invitation.created', { entityType: 'TenantInvitation', entityId: invitation.id, metadata: { email: input.email, role: role.key } }), tx)
    const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, select: { name: true } })
    const inviter = await tx.user.findUniqueOrThrow({ where: { id: inviterId }, select: { email: true, displayName: true } })
    return { invitation, tenant, inviter }
  })

  const url = new URL('/invitations/accept', ENV.APP_URL)
  url.searchParams.set('token', token)
  await sendMailSafely(invitationTemplate(input.email, tenant.name, inviter.displayName ?? inviter.email, role.name, url.toString()))
  await publish({ type: 'invitation.created', tenantId: ctx.tenantId, tenantName: tenant.name, email: input.email, roleName: role.name })
  return { ...serializeInvitation({ ...invitation, role }), ...(ENV.NODE_ENV !== 'production' ? { devAcceptUrl: url.toString() } : {}) }
}

function serializeInvitation(i: { id: string; email: string; status: string; expiresAt: Date; createdAt: Date; acceptedAt?: Date | null; role: { id: string; key: string; name: string } }) {
  const expired = i.status === 'PENDING' && i.expiresAt <= new Date()
  return { id: i.id, email: i.email, status: expired ? 'EXPIRED' : i.status, expiresAt: i.expiresAt, createdAt: i.createdAt, acceptedAt: i.acceptedAt ?? null, role: { id: i.role.id, key: i.role.key, name: i.role.name } }
}

export async function listInvitations(ctx: TenantContext, status?: string) {
  const rows = await prisma.tenantInvitation.findMany({
    where: { tenantId: ctx.tenantId, ...(status === 'PENDING' ? { status: 'PENDING', expiresAt: { gt: new Date() } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { role: true, invitedBy: { select: { email: true, displayName: true } } },
  })
  return rows.map((r) => ({ ...serializeInvitation(r), invitedBy: r.invitedBy }))
}

export async function revokeInvitation(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'TENANT_MEMBER_INVITE')
  const r = await prisma.tenantInvitation.updateMany({ where: { id, tenantId: ctx.tenantId, status: 'PENDING' }, data: { status: 'REVOKED', revokedAt: new Date() } })
  if (r.count === 0) throw notFound('Invitation')
  await audit(fromCtx(ctx, 'invitation.revoked', { entityType: 'TenantInvitation', entityId: id }))
}

export async function findValidInvitation(token: string) {
  const inv = await prisma.tenantInvitation.findUnique({ where: { tokenHash: sha256(token) }, include: { tenant: true, role: true } })
  if (!inv || inv.status !== 'PENDING' || inv.expiresAt <= new Date() || inv.tenant.status !== 'ACTIVE') return null
  return inv
}

/** Public preview for the accept page (no secrets, no other members). */
export async function previewInvitation(token: string) {
  const inv = await findValidInvitation(token)
  if (!inv) throw badRequest('Invitation is invalid or has expired')
  return { tenant: { name: inv.tenant.name }, role: { name: inv.role.name }, email: inv.email, expiresAt: inv.expiresAt }
}

export async function acceptInvitationForUser(token: string, userId: string, meta: RequestMeta) {
  const inv = await findValidInvitation(token)
  if (!inv) throw badRequest('Invitation is invalid or has expired')
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  if (user.emailNormalized !== inv.emailNormalized) {
    await audit({ tenantId: inv.tenantId, action: 'invitation.accept_mismatch', outcome: 'DENIED', actorId: userId, entityType: 'TenantInvitation', entityId: inv.id, ip: meta.ip, requestId: meta.requestId })
    throw forbidden('This invitation was sent to a different email address')
  }
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.tenantInvitation.updateMany({ where: { id: inv.id, status: 'PENDING' }, data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedById: userId } })
    if (claimed.count !== 1) throw badRequest('Invitation is invalid or has expired')
    const membership = await tx.tenantMembership.upsert({
      where: { tenantId_userId: { tenantId: inv.tenantId, userId } },
      create: { tenantId: inv.tenantId, userId, roleId: inv.roleId },
      update: { roleId: inv.roleId, status: 'ACTIVE', joinedAt: new Date() },
    })
    if (!user.emailVerifiedAt) await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } })
    await audit({ tenantId: inv.tenantId, action: 'invitation.accepted', actorId: userId, entityType: 'TenantMembership', entityId: membership.id, metadata: { role: inv.role.key }, ip: meta.ip, requestId: meta.requestId }, tx)
    return { tenantId: inv.tenantId, tenantName: inv.tenant.name, membershipId: membership.id }
  })
}

export async function myPendingInvitations(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { emailNormalized: true } })
  const rows = await prisma.tenantInvitation.findMany({
    where: { emailNormalized: user.emailNormalized, status: 'PENDING', expiresAt: { gt: new Date() }, tenant: { status: 'ACTIVE' } },
    include: { tenant: { select: { name: true } }, role: { select: { name: true } }, invitedBy: { select: { email: true, displayName: true } } },
    orderBy: { createdAt: 'desc' },
  })
  // The token is not returned (only its hash exists); accepting from the list uses the id.
  return rows.map((r) => ({ id: r.id, tenant: r.tenant, role: r.role, invitedBy: r.invitedBy, expiresAt: r.expiresAt }))
}

/** Accept from the in-app list: authorised by matching the signed-in user's verified email. */
export async function acceptInvitationById(invitationId: string, userId: string, meta: RequestMeta) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  const inv = await prisma.tenantInvitation.findFirst({
    where: { id: invitationId, emailNormalized: user.emailNormalized, status: 'PENDING', expiresAt: { gt: new Date() }, tenant: { status: 'ACTIVE' } },
    include: { tenant: true, role: true },
  })
  if (!inv) throw notFound('Invitation')
  if (!user.emailVerifiedAt) throw forbidden('Verify your email address first, or use the link in the invitation email')
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.tenantInvitation.updateMany({ where: { id: inv.id, status: 'PENDING' }, data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedById: userId } })
    if (claimed.count !== 1) throw notFound('Invitation')
    const membership = await tx.tenantMembership.upsert({
      where: { tenantId_userId: { tenantId: inv.tenantId, userId } },
      create: { tenantId: inv.tenantId, userId, roleId: inv.roleId },
      update: { roleId: inv.roleId, status: 'ACTIVE', joinedAt: new Date() },
    })
    await audit({ tenantId: inv.tenantId, action: 'invitation.accepted', actorId: userId, entityType: 'TenantMembership', entityId: membership.id, metadata: { role: inv.role.key }, ip: meta.ip, requestId: meta.requestId }, tx)
    return { tenantId: inv.tenantId, tenantName: inv.tenant.name }
  })
}

export async function declineInvitationById(invitationId: string, userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  const r = await prisma.tenantInvitation.updateMany({ where: { id: invitationId, emailNormalized: user.emailNormalized, status: 'PENDING' }, data: { status: 'REVOKED', revokedAt: new Date() } })
  if (r.count === 0) throw notFound('Invitation')
}

// -------------------------------------------------------------------- roles

/**
 * The one shape a role is returned in. listRoles, createRole and updateRole all
 * go through this: a client that renders the response of a save must not get a
 * different (and permission-less) object than the one the list gives it.
 */
function serializeRole(
  role: { id: string; key: string; name: string; description: string | null; isSystem: boolean },
  permissions: readonly Permission[],
  memberCount: number,
) {
  return { id: role.id, key: role.key, name: role.name, description: role.description, isSystem: role.isSystem, permissions: [...permissions].sort(), memberCount }
}

export async function listRoles(ctx: TenantContext) {
  const roles = await prisma.tenantRole.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
    include: { permissions: { where: { allowed: true }, select: { permission: true } }, _count: { select: { memberships: { where: { status: 'ACTIVE' } } } } },
  })
  return roles.map((r) => serializeRole(r, r.permissions.map((p) => p.permission), r._count.memberships))
}

export const roleInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string()).max(ALL_PERMISSIONS.length),
})

function validatePermissions(ctx: TenantContext, input: string[]): Permission[] {
  const invalid = input.filter((p) => !isPermission(p))
  if (invalid.length) throw unprocessable(`Unknown permissions: ${invalid.join(', ')}`, 'UNKNOWN_PERMISSION')
  const perms = [...new Set(input)] as Permission[]
  const beyond = perms.filter((p) => !ctx.permissions.has(p))
  if (beyond.length) throw forbidden(`You cannot grant permissions you do not have: ${beyond.join(', ')}`)
  if (perms.includes('TENANT_DELETE')) throw forbidden('TENANT_DELETE is reserved for the Owner role')
  return perms
}

export async function createRole(ctx: TenantContext, input: z.infer<typeof roleInputSchema>) {
  assertPermission(ctx, 'TENANT_ROLE_MANAGE')
  const perms = validatePermissions(ctx, input.permissions)
  const key = `CUSTOM_${input.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)}`
  return prisma.$transaction(async (tx) => {
    const role = await tx.tenantRole.create({
      data: { tenantId: ctx.tenantId, key, name: input.name, description: input.description, isSystem: false },
    })
    // One insert for the whole set, not one per permission — see seedSystemRoles.
    if (perms.length) await tx.tenantRolePermission.createMany({ data: perms.map((permission) => ({ roleId: role.id, permission })) })
    await audit(fromCtx(ctx, 'role.created', { entityType: 'TenantRole', entityId: role.id, metadata: { key, permissions: perms } }), tx)
    return serializeRole(role, perms, 0)
  })
}

export async function updateRole(ctx: TenantContext, roleId: string, input: z.infer<typeof roleInputSchema>) {
  assertPermission(ctx, 'TENANT_ROLE_MANAGE')
  const role = await prisma.tenantRole.findFirst({ where: { id: roleId, tenantId: ctx.tenantId } })
  if (!role) throw notFound('Role')
  if (role.isSystem) throw unprocessable('System roles cannot be modified; create a custom role instead', 'SYSTEM_ROLE')
  const perms = validatePermissions(ctx, input.permissions)
  return prisma.$transaction(async (tx) => {
    await tx.tenantRolePermission.deleteMany({ where: { roleId } })
    const updated = await tx.tenantRole.update({
      where: { id: roleId },
      data: { name: input.name, description: input.description },
    })
    if (perms.length) await tx.tenantRolePermission.createMany({ data: perms.map((permission) => ({ roleId, permission })) })
    await audit(fromCtx(ctx, 'role.updated', { entityType: 'TenantRole', entityId: roleId, metadata: { permissions: perms } }), tx)
    const memberCount = await tx.tenantMembership.count({ where: { roleId, status: 'ACTIVE' } })
    return serializeRole(updated, perms, memberCount)
  })
}

export async function deleteRole(ctx: TenantContext, roleId: string) {
  assertPermission(ctx, 'TENANT_ROLE_MANAGE')
  const role = await prisma.tenantRole.findFirst({
    where: { id: roleId, tenantId: ctx.tenantId },
    include: { _count: { select: { memberships: { where: { status: 'ACTIVE' } }, invitations: { where: { status: 'PENDING' } } } } },
  })
  if (!role) throw notFound('Role')
  if (role.isSystem) throw unprocessable('System roles cannot be deleted', 'SYSTEM_ROLE')
  if (role._count.memberships > 0 || role._count.invitations > 0) throw conflict('Reassign members and pending invitations before deleting this role', 'ROLE_IN_USE')
  await prisma.$transaction(async (tx) => {
    await tx.tenantMembership.deleteMany({ where: { roleId, status: { not: 'ACTIVE' } } })
    await tx.tenantInvitation.deleteMany({ where: { roleId, status: { not: 'PENDING' } } })
    await tx.tenantRole.delete({ where: { id: roleId } })
    await audit(fromCtx(ctx, 'role.deleted', { entityType: 'TenantRole', entityId: roleId, metadata: { key: role.key } }), tx)
  })
}
