import type { FastifyReply, FastifyRequest } from 'fastify'
import { forbidden, notFound } from '../../domain/errors'
import type { Permission } from '../../domain/policies/permissions'
import { metrics } from '../../infrastructure/observability/metrics'
import { audit } from '../../modules/audit/audit.service'

/**
 * Function-level authorization. Runs after tenantContext; every listed
 * permission is required. Denials are audited (suspicious access attempts).
 */
export function requirePermission(...required: Permission[]) {
  return async function permissionGuard(request: FastifyRequest, _reply: FastifyReply) {
    const ctx = request.tenant
    if (!ctx) throw notFound('Tenant')
    const missing = required.filter((p) => !ctx.permissions.has(p))
    if (missing.length === 0) return
    metrics.inc('security_events_total', { kind: 'permission_denied' })
    await audit({
      tenantId: ctx.tenantId,
      actorId: ctx.actor.type === 'user' ? ctx.actor.userId : ctx.actor.type === 'api_key' ? ctx.actor.createdById : null,
      actorType: ctx.actor.type,
      apiKeyId: ctx.actor.type === 'api_key' ? ctx.actor.apiKeyId : null,
      action: 'authz.denied',
      outcome: 'DENIED',
      metadata: { route: request.routeOptions.url, method: request.method, missing },
      ip: request.ip,
      userAgent: request.headers['user-agent'],
      requestId: String(request.id),
    })
    throw forbidden()
  }
}
