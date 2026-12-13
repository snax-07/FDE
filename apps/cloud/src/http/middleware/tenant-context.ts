import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify'
import { prisma } from '../../infrastructure/database/client'
import { notFound } from '../../domain/errors'
import { isPermission, NON_API_KEY_PERMISSIONS, type Permission } from '../../domain/policies/permissions'
import type { TenantContext } from '../../domain/policies/tenant-context'
import { metrics } from '../../infrastructure/observability/metrics'
import { authenticate } from './authentication'
import { requirePermission } from './authorization'

declare module 'fastify' {
  interface FastifyRequest {
    tenant?: TenantContext
  }
  interface FastifyContextConfig {
    /** Allow archived/suspended tenants (e.g. restore, read-only views). */
    allowInactiveTenant?: boolean
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function memberPermissions(tenantId: string, userId: string) {
  const membership = await prisma.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    include: {
      role: { select: { key: true, permissions: { where: { allowed: true }, select: { permission: true } } } },
      tenant: { select: { slug: true, status: true } },
    },
  })
  if (!membership || membership.status !== 'ACTIVE') return null
  return membership
}

/**
 * Resolves `:tenantId` into a verified TenantContext. The tenant id in the URL
 * is only a *selector*: access is granted solely from the server-side
 * membership (or API key binding). Anything the caller cannot access yields
 * 404 so tenant ids cannot be probed.
 */
export async function tenantContext(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const tenantId = (request.params as { tenantId?: string }).tenantId
  const principal = request.principal
  if (!tenantId || !UUID.test(tenantId) || !principal) throw notFound('Tenant')
  const allowInactive = request.routeOptions.config?.allowInactiveTenant === true

  const deny = () => {
    metrics.inc('security_events_total', { kind: 'tenant_access_denied' })
    request.log.warn({ tenantId, principalType: principal.type }, 'tenant access denied')
    return notFound('Tenant')
  }

  if (principal.type === 'user') {
    const m = await memberPermissions(tenantId, principal.userId)
    if (!m || (m.tenant.status !== 'ACTIVE' && !allowInactive)) throw deny()
    request.tenant = {
      tenantId,
      tenantSlug: m.tenant.slug,
      actor: { type: 'user', userId: principal.userId, membershipId: m.id, roleKey: m.role.key, sessionId: principal.sessionId },
      permissions: new Set(m.role.permissions.map((p) => p.permission)),
      requestId: String(request.id),
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    }
    return
  }

  // API key: bound to exactly one tenant; effective permissions are the key's
  // scopes intersected with what its creator currently holds there.
  if (principal.tenantId !== tenantId) throw deny()
  const creator = await memberPermissions(tenantId, principal.createdById)
  if (!creator || creator.tenant.status !== 'ACTIVE') throw deny()
  const creatorPerms = new Set(creator.role.permissions.map((p) => p.permission))
  // Reserved permissions are rejected when a key is minted, but enforce it here
  // too: the list can grow after a key was issued, and a key that predates the
  // change must not keep an interactive-only permission.
  const effective = principal.scopes.filter(
    (s): s is Permission => isPermission(s) && creatorPerms.has(s) && !NON_API_KEY_PERMISSIONS.includes(s),
  )
  request.tenant = {
    tenantId,
    tenantSlug: creator.tenant.slug,
    actor: { type: 'api_key', apiKeyId: principal.apiKeyId, createdById: principal.createdById },
    permissions: new Set(effective),
    requestId: String(request.id),
    ip: request.ip,
    userAgent: request.headers['user-agent'],
  }
}

export function requireTenant(request: FastifyRequest): TenantContext {
  if (!request.tenant) throw notFound('Tenant')
  return request.tenant
}

/** Standard pre-handler chain for tenant-scoped routes. */
export function tenantGuard(...permissions: Permission[]): preHandlerHookHandler[] {
  return [authenticate, tenantContext, requirePermission(...permissions)] as preHandlerHookHandler[]
}
