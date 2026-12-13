import type { Permission } from './permissions'
import { forbidden } from '../errors'

/**
 * The only way services learn which tenant they act for. It is built server-side
 * from an authenticated principal + verified membership (or API key row), never
 * from client-supplied identifiers alone.
 */
export type TenantContext = {
  tenantId: string
  tenantSlug: string
  actor:
    | { type: 'user'; userId: string; membershipId: string; roleKey: string; sessionId?: string }
    | { type: 'api_key'; apiKeyId: string; createdById: string }
    | { type: 'system'; reason: string }
  permissions: ReadonlySet<Permission>
  requestId?: string
  ip?: string
  userAgent?: string
}

export function hasPermission(ctx: TenantContext, permission: Permission): boolean {
  return ctx.permissions.has(permission)
}

export function assertPermission(ctx: TenantContext, ...required: Permission[]): void {
  for (const p of required) if (!ctx.permissions.has(p)) throw forbidden()
}

/** User id to attribute writes to (API keys act on behalf of their creator). */
export function actorUserId(ctx: TenantContext): string | null {
  if (ctx.actor.type === 'user') return ctx.actor.userId
  if (ctx.actor.type === 'api_key') return ctx.actor.createdById
  return null
}

export function systemContext(tenantId: string, tenantSlug: string, reason: string, permissions: Iterable<Permission>): TenantContext {
  return { tenantId, tenantSlug, actor: { type: 'system', reason }, permissions: new Set(permissions) }
}
