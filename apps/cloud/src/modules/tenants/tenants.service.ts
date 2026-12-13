import { z } from 'zod'
import type { Prisma, Tenant, User } from '@prisma/client'
import ENV from '../../config/env'
import { prisma, type DbOrTx, type Tx } from '../../infrastructure/database/client'
import { conflict, forbidden, notFound, unprocessable } from '../../domain/errors'
import { SYSTEM_ROLES, SYSTEM_ROLE_KEYS, type Permission } from '../../domain/policies/permissions'
import { assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import type { RequestMeta } from '../auth/auth.service'

export function canCreateTenants(user: Pick<User, 'platformRole' | 'canCreateTenants' | 'emailVerifiedAt'>): boolean {
  if (user.platformRole === 'PLATFORM_ADMIN' || user.canCreateTenants) return true
  if (ENV.TENANT_CREATION_POLICY === 'restricted') return false
  return !ENV.REQUIRE_EMAIL_VERIFICATION || Boolean(user.emailVerifiedAt)
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/**
 * Creates the four system roles with their default permissions.
 *
 * The permission rows go in with a single createMany rather than as nested
 * creates on each role. A new workspace seeds ~143 of them, and a nested create
 * is one round trip per row: against a database a continent away that is enough
 * on its own to exhaust the interactive transaction budget, which is how this
 * first showed up (P2028 on tenant creation). The work was never the problem —
 * the round trips were.
 */
export async function seedSystemRoles(tx: Tx, tenantId: string) {
  const ids: Record<string, string> = {}
  const permissionRows: { roleId: string; permission: Permission }[] = []
  for (const key of SYSTEM_ROLE_KEYS) {
    const def = SYSTEM_ROLES[key]
    const role = await tx.tenantRole.create({
      data: { tenantId, key, name: def.name, description: def.description, isSystem: true },
    })
    ids[key] = role.id
    for (const permission of def.permissions) permissionRows.push({ roleId: role.id, permission })
  }
  await tx.tenantRolePermission.createMany({ data: permissionRows })
  return ids as Record<(typeof SYSTEM_ROLE_KEYS)[number], string>
}

export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, digits and hyphens')
    .min(2)
    .max(48)
    .optional(),
  description: z.string().trim().max(500).optional(),
  industry: z.string().trim().max(60).optional(),
})

export async function createTenant(userId: string, input: z.infer<typeof createTenantSchema>, meta: RequestMeta) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  if (!canCreateTenants(user)) {
    await audit({ action: 'tenant.create.denied', outcome: 'DENIED', actorId: userId, ip: meta.ip, requestId: meta.requestId })
    throw forbidden('You are not allowed to create tenants. Ask a workspace owner to invite you instead.')
  }
  const owned = await prisma.tenant.count({ where: { createdById: userId, status: { not: 'ARCHIVED' } } })
  if (owned >= ENV.MAX_TENANTS_PER_USER) throw unprocessable(`You can own at most ${ENV.MAX_TENANTS_PER_USER} active tenants`, 'TENANT_QUOTA')

  const baseSlug = input.slug ?? (slugify(input.name) || 'tenant')
  if (input.slug && (await prisma.tenant.findUnique({ where: { slug: input.slug }, select: { id: true } }))) {
    throw conflict('That tenant slug is already taken', 'SLUG_TAKEN')
  }
  let slug = baseSlug
  for (let i = 2; !input.slug && (await prisma.tenant.findUnique({ where: { slug }, select: { id: true } })); i++) {
    slug = `${baseSlug}-${i}`.slice(0, 48)
  }

  return prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: { name: input.name, slug, description: input.description, industry: input.industry, createdById: userId },
    })
    const roles = await seedSystemRoles(tx, tenant.id)
    await tx.tenantMembership.create({ data: { tenantId: tenant.id, userId, roleId: roles.OWNER } })
    await audit({ tenantId: tenant.id, action: 'tenant.created', actorId: userId, entityType: 'Tenant', entityId: tenant.id, metadata: { name: tenant.name, slug }, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId }, tx)
    return tenant
  })
}

export async function listTenantsForUser(userId: string) {
  const memberships = await prisma.tenantMembership.findMany({
    where: { userId, status: 'ACTIVE' },
    orderBy: { joinedAt: 'asc' },
    include: {
      role: { select: { key: true, name: true } },
      tenant: { include: { _count: { select: { memberships: { where: { status: 'ACTIVE' } }, agents: { where: { archivedAt: null } } } } } },
    },
  })
  return memberships.map((m) => ({
    id: m.tenant.id,
    name: m.tenant.name,
    slug: m.tenant.slug,
    description: m.tenant.description,
    industry: m.tenant.industry,
    status: m.tenant.status,
    createdAt: m.tenant.createdAt,
    role: m.role,
    memberCount: m.tenant._count.memberships,
    agentCount: m.tenant._count.agents,
  }))
}

/**
 * The one shape a tenant is returned in. A mutation must answer with the same
 * object its GET does — the dashboard reads `permissions` from here to decide
 * which controls to render, so a thinner response written into the cache would
 * blank the UI's permissions until the next refetch.
 */
async function serializeTenant(ctx: TenantContext, t: Tenant, db: DbOrTx = prisma) {
  const role =
    ctx.actor.type === 'user'
      ? await db.tenantMembership.findUnique({ where: { id: ctx.actor.membershipId }, select: { role: { select: { key: true, name: true } } } })
      : null
  return { ...t, role: role?.role ?? null, permissions: [...ctx.permissions].sort() }
}

export async function getTenant(ctx: TenantContext) {
  const t = await prisma.tenant.findUnique({ where: { id: ctx.tenantId } })
  if (!t) throw notFound('Tenant')
  return serializeTenant(ctx, t)
}

/** Real aggregate numbers for the tenant overview page. */
export async function tenantOverview(ctx: TenantContext) {
  const tenantId = ctx.tenantId
  const since = new Date(Date.now() - 24 * 3_600_000)
  const [agents, runsByStatus, connectors, members, invitations, approvals, jobs, recentRuns] = await Promise.all([
    prisma.agent.groupBy({ by: ['status'], where: { tenantId }, _count: true }),
    prisma.agentRun.groupBy({ by: ['status'], where: { tenantId, createdAt: { gt: since } }, _count: true }),
    prisma.edgeConnector.groupBy({ by: ['status'], where: { tenantId }, _count: true }),
    prisma.tenantMembership.count({ where: { tenantId, status: 'ACTIVE' } }),
    prisma.tenantInvitation.count({ where: { tenantId, status: 'PENDING', expiresAt: { gt: new Date() } } }),
    prisma.approvalRequest.count({ where: { tenantId, status: 'PENDING' } }),
    prisma.job.groupBy({ by: ['status'], where: { tenantId, status: { in: ['QUEUED', 'RETRYING', 'RUNNING', 'DEAD'] } }, _count: true }),
    ctx.permissions.has('RUN_READ')
      ? prisma.agentRun.findMany({
          where: { tenantId },
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: { id: true, status: true, createdAt: true, finishedAt: true, totalLatencyMs: true, agent: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
  ])
  const toMap = (rows: { _count: number }[], key: string) => Object.fromEntries(rows.map((r) => [(r as unknown as Record<string, string>)[key], r._count]))
  return {
    agents: toMap(agents, 'status'),
    runsLast24h: toMap(runsByStatus, 'status'),
    connectors: toMap(connectors, 'status'),
    members,
    pendingInvitations: invitations,
    pendingApprovals: approvals,
    jobs: toMap(jobs, 'status'),
    recentRuns,
  }
}

export const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  industry: z.string().trim().max(60).nullable().optional(),
})

export async function updateTenant(ctx: TenantContext, input: z.infer<typeof updateTenantSchema>) {
  assertPermission(ctx, 'TENANT_UPDATE')
  return prisma.$transaction(async (tx) => {
    const t = await tx.tenant.update({ where: { id: ctx.tenantId }, data: input })
    await audit(fromCtx(ctx, 'tenant.updated', { entityType: 'Tenant', entityId: t.id, metadata: { fields: Object.keys(input) } }), tx)
    return serializeTenant(ctx, t, tx)
  })
}

export async function archiveTenant(ctx: TenantContext, confirmSlug: string) {
  assertPermission(ctx, 'TENANT_DELETE')
  if (confirmSlug !== ctx.tenantSlug) throw unprocessable('Type the tenant slug to confirm', 'CONFIRMATION_MISMATCH')
  return prisma.$transaction(async (tx) => {
    await tx.apiKey.updateMany({ where: { tenantId: ctx.tenantId, revokedAt: null }, data: { revokedAt: new Date() } })
    await tx.edgeConnector.updateMany({ where: { tenantId: ctx.tenantId, status: { not: 'REVOKED' } }, data: { status: 'REVOKED', revokedAt: new Date(), enrollmentTokenHash: null } })
    await tx.agentRun.updateMany({ where: { tenantId: ctx.tenantId, status: { in: ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'] } }, data: { status: 'CANCELLED', finishedAt: new Date(), error: 'Tenant archived' } })
    await tx.job.updateMany({ where: { tenantId: ctx.tenantId, status: { in: ['QUEUED', 'RETRYING'] } }, data: { status: 'CANCELLED', finishedAt: new Date() } })
    const t = await tx.tenant.update({ where: { id: ctx.tenantId }, data: { status: 'ARCHIVED', archivedAt: new Date() } })
    await audit(fromCtx(ctx, 'tenant.archived', { entityType: 'Tenant', entityId: t.id }), tx)
    return serializeTenant(ctx, t, tx)
  })
}

export async function restoreTenant(ctx: TenantContext) {
  assertPermission(ctx, 'TENANT_DELETE')
  const t = await prisma.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId } })
  if (t.status !== 'ARCHIVED') throw unprocessable('Tenant is not archived')
  return prisma.$transaction(async (tx) => {
    const r = await tx.tenant.update({ where: { id: ctx.tenantId }, data: { status: 'ACTIVE', archivedAt: null } })
    await audit(fromCtx(ctx, 'tenant.restored', { entityType: 'Tenant', entityId: r.id }), tx)
    return r
  })
}

// ---------------------------------------------------------------- settings

/** Allow-listed tenant settings with validation and defaults. Unknown keys are rejected. */
export const SETTINGS = {
  'runs.maxConcurrent': { schema: z.number().int().min(1).max(100), default: 5, description: 'Maximum agent runs executing at once in this tenant' },
  'runs.defaultTimeoutMs': { schema: z.number().int().min(1_000).max(600_000), default: 120_000, description: 'Default run timeout when an agent policy does not set one' },
  'runs.maxInputChars': { schema: z.number().int().min(100).max(200_000), default: 20_000, description: 'Largest accepted run input' },
  'apiKeys.maxTtlDays': { schema: z.number().int().min(1).max(365), default: 90, description: 'Longest allowed API key lifetime' },
  'connectors.heartbeatIntervalSec': { schema: z.number().int().min(10).max(300), default: 30, description: 'Heartbeat interval sent to connectors' },
  'invitations.ttlDays': { schema: z.number().int().min(1).max(30), default: 7, description: 'Invitation validity' },
} as const
export type SettingKey = keyof typeof SETTINGS

export async function getSettings(tenantId: string, db: DbOrTx = prisma) {
  const rows = await db.tenantSetting.findMany({ where: { tenantId } })
  const stored = new Map(rows.map((r) => [r.key, r.value]))
  return Object.fromEntries(
    (Object.keys(SETTINGS) as SettingKey[]).map((k) => [k, { value: stored.has(k) ? stored.get(k) : SETTINGS[k].default, default: SETTINGS[k].default, description: SETTINGS[k].description, overridden: stored.has(k) }]),
  ) as Record<SettingKey, { value: number; default: number; description: string; overridden: boolean }>
}

export async function getSetting<K extends SettingKey>(tenantId: string, key: K, db: DbOrTx = prisma): Promise<number> {
  const row = await db.tenantSetting.findUnique({ where: { tenantId_key: { tenantId, key } } })
  const parsed = row ? SETTINGS[key].schema.safeParse(row.value) : null
  return parsed?.success ? parsed.data : SETTINGS[key].default
}

export const updateSettingsSchema = z.record(z.string(), z.union([z.number(), z.null()]))

export async function updateSettings(ctx: TenantContext, input: Record<string, number | null>) {
  assertPermission(ctx, 'TENANT_SETTINGS_MANAGE')
  const errors: { path: string; message: string }[] = []
  for (const [k, v] of Object.entries(input)) {
    if (!(k in SETTINGS)) errors.push({ path: k, message: 'Unknown setting' })
    else if (v !== null) {
      const r = SETTINGS[k as SettingKey].schema.safeParse(v)
      if (!r.success) errors.push({ path: k, message: r.error.issues[0]?.message ?? 'Invalid value' })
    }
  }
  if (errors.length) throw unprocessable(errors.map((e) => `${e.path}: ${e.message}`).join('; '), 'INVALID_SETTINGS')
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(input)) {
      if (value === null) await tx.tenantSetting.deleteMany({ where: { tenantId: ctx.tenantId, key } })
      else
        await tx.tenantSetting.upsert({
          where: { tenantId_key: { tenantId: ctx.tenantId, key } },
          create: { tenantId: ctx.tenantId, key, value: value as Prisma.InputJsonValue },
          update: { value: value as Prisma.InputJsonValue },
        })
    }
    await audit(fromCtx(ctx, 'tenant.settings.updated', { metadata: { changes: input } }), tx)
  })
  return getSettings(ctx.tenantId)
}
