import { z } from 'zod'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { generateApiKey } from '../../infrastructure/crypto/api-key-hashing'
import { forbidden, notFound, unprocessable } from '../../domain/errors'
import { isPermission, NON_API_KEY_PERMISSIONS, type Permission } from '../../domain/policies/permissions'
import { assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { getSetting } from '../tenants/tenants.service'

export const createApiKeySchema = z.object({
  name: z.string().trim().min(2).max(60),
  scopes: z.array(z.string()).min(1).max(60),
  expiresInDays: z.number().int().min(1).max(365),
})

export async function listApiKeys(ctx: TenantContext) {
  assertPermission(ctx, 'API_KEY_READ')
  const rows = await prisma.apiKey.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { createdBy: { select: { email: true, displayName: true } } },
  })
  const now = new Date()
  return rows.map((k) => ({
    id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, createdBy: k.createdBy, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt,
    expiresAt: k.expiresAt, revokedAt: k.revokedAt,
    status: k.revokedAt ? 'REVOKED' : k.expiresAt && k.expiresAt <= now ? 'EXPIRED' : 'ACTIVE',
  }))
}

export async function createApiKey(ctx: TenantContext, input: z.infer<typeof createApiKeySchema>) {
  assertPermission(ctx, 'API_KEY_CREATE')
  if (ctx.actor.type !== 'user') throw forbidden('API keys can only be created from a user session')
  const unknown = input.scopes.filter((s) => !isPermission(s))
  if (unknown.length) throw unprocessable(`Unknown scopes: ${unknown.join(', ')}`, 'UNKNOWN_SCOPE')
  const scopes = [...new Set(input.scopes)] as Permission[]
  const reserved = scopes.filter((s) => NON_API_KEY_PERMISSIONS.includes(s))
  if (reserved.length) throw unprocessable(`These permissions cannot be granted to API keys: ${reserved.join(', ')}`, 'RESERVED_SCOPE')
  const beyond = scopes.filter((s) => !ctx.permissions.has(s))
  if (beyond.length) throw forbidden(`You cannot grant scopes you do not hold: ${beyond.join(', ')}`)
  const maxDays = await getSetting(ctx.tenantId, 'apiKeys.maxTtlDays')
  if (input.expiresInDays > maxDays) throw unprocessable(`Keys in this tenant may live at most ${maxDays} days`, 'TTL_TOO_LONG')
  const active = await prisma.apiKey.count({ where: { tenantId: ctx.tenantId, revokedAt: null } })
  if (active >= 100) throw unprocessable('Too many active API keys; revoke unused keys first', 'API_KEY_QUOTA')

  const { key, prefix, keyHash } = generateApiKey(ENV.NODE_ENV === 'production' ? 'live' : 'test')
  const row = await prisma.$transaction(async (tx) => {
    const r = await tx.apiKey.create({
      data: { tenantId: ctx.tenantId, createdById: ctx.actor.type === 'user' ? ctx.actor.userId : '', name: input.name, prefix, keyHash, scopes, expiresAt: new Date(Date.now() + input.expiresInDays * 86_400_000) },
    })
    await audit(fromCtx(ctx, 'api_key.created', { entityType: 'ApiKey', entityId: r.id, metadata: { name: r.name, prefix, scopes, expiresAt: r.expiresAt } }), tx)
    return r
  })
  // Plaintext key is returned once; only its hash is stored.
  return { id: row.id, name: row.name, prefix, scopes, expiresAt: row.expiresAt, createdAt: row.createdAt, key }
}

export async function revokeApiKey(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'API_KEY_REVOKE')
  const r = await prisma.apiKey.updateMany({ where: { id, tenantId: ctx.tenantId, revokedAt: null }, data: { revokedAt: new Date() } })
  if (r.count === 0) throw notFound('API key')
  await audit(fromCtx(ctx, 'api_key.revoked', { entityType: 'ApiKey', entityId: id }))
}
