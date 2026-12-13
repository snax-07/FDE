import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PlatformRole } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { safeEqual, sha256 } from '../../infrastructure/crypto/tokens'
import { API_KEY_PATTERN, hashApiKey } from '../../infrastructure/crypto/api-key-hashing'
import { forbidden, unauthorized } from '../../domain/errors'
import { CSRF_COOKIE, CSRF_HEADER, SAFE_METHODS, SESSION_COOKIE, SESSION_TOUCH_INTERVAL_MS } from '../../shared/constants'
import { metrics } from '../../infrastructure/observability/metrics'
import ENV from '../../config/env'
import { audit } from '../../modules/audit/audit.service'

export type UserPrincipal = {
  type: 'user'
  userId: string
  email: string
  displayName: string | null
  platformRole: PlatformRole
  sessionId: string
  via: 'cookie' | 'bearer'
}

export type ApiKeyPrincipal = {
  type: 'api_key'
  apiKeyId: string
  tenantId: string
  scopes: string[]
  createdById: string
}

export type Principal = UserPrincipal | ApiKeyPrincipal

declare module 'fastify' {
  interface FastifyRequest {
    principal?: Principal
  }
}

function bearer(request: FastifyRequest): string | null {
  const h = request.headers.authorization
  if (!h) return null
  const m = /^Bearer\s+(\S{20,512})$/i.exec(h)
  if (!m) throw unauthorized('Malformed Authorization header')
  return m[1]
}

export function allowedOrigins(): Set<string> {
  return new Set([new URL(ENV.APP_URL).origin, ...ENV.CORS_ORIGINS.map((o) => new URL(o).origin)])
}

/**
 * Cookie-authenticated, state-changing requests must (1) come from an allowed
 * Origin when the browser sends one and (2) carry the per-session CSRF token
 * (double-submit: header must equal the cookie, and its hash must match the
 * value bound to the session).
 */
function enforceCsrf(request: FastifyRequest, csrfTokenHash: string | null) {
  if (SAFE_METHODS.has(request.method)) return
  const origin = request.headers.origin
  if (origin && !allowedOrigins().has(origin)) {
    metrics.inc('security_events_total', { kind: 'bad_origin' })
    throw forbidden('Cross-origin request rejected')
  }
  const header = request.headers[CSRF_HEADER]
  const cookie = request.cookies?.[CSRF_COOKIE]
  if (typeof header !== 'string' || !cookie || !csrfTokenHash || !safeEqual(header, cookie) || !safeEqual(sha256(header), csrfTokenHash)) {
    metrics.inc('security_events_total', { kind: 'csrf' })
    throw forbidden('CSRF token missing or invalid')
  }
}

async function resolveSession(request: FastifyRequest, token: string, via: 'cookie' | 'bearer'): Promise<UserPrincipal> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, displayName: true, platformRole: true, isActive: true } } },
  })
  const now = new Date()
  if (!session || session.revokedAt || session.expiresAt <= now || session.idleExpiresAt <= now || !session.user.isActive) {
    metrics.inc('auth_events_total', { outcome: 'session_rejected' })
    throw unauthorized('Session is invalid or has expired')
  }
  if (via === 'cookie') enforceCsrf(request, session.csrfTokenHash)

  if (!session.lastUsedAt || now.getTime() - session.lastUsedAt.getTime() > SESSION_TOUCH_INTERVAL_MS) {
    const idle = new Date(now.getTime() + ENV.SESSION_IDLE_TTL_HOURS * 3_600_000)
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: now, idleExpiresAt: idle < session.expiresAt ? idle : session.expiresAt },
    })
  }
  return {
    type: 'user',
    userId: session.user.id,
    email: session.user.email,
    displayName: session.user.displayName,
    platformRole: session.user.platformRole,
    sessionId: session.id,
    via,
  }
}

async function resolveApiKey(request: FastifyRequest, key: string): Promise<ApiKeyPrincipal> {
  const row = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(key) },
    include: { tenant: { select: { status: true } }, createdBy: { select: { isActive: true } } },
  })
  const now = new Date()
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt <= now) || row.tenant.status !== 'ACTIVE' || !row.createdBy.isActive) {
    metrics.inc('auth_events_total', { outcome: 'api_key_rejected' })
    await audit({ action: 'auth.api_key.rejected', outcome: 'FAILURE', actorType: 'anonymous', ip: request.ip, userAgent: request.headers['user-agent'], requestId: String(request.id), metadata: { prefix: API_KEY_PATTERN.exec(key)?.[2] } })
    throw unauthorized('API key is invalid, expired or revoked')
  }
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: now } })
  }
  return { type: 'api_key', apiKeyId: row.id, tenantId: row.tenantId, scopes: row.scopes, createdById: row.createdById }
}

async function resolvePrincipal(request: FastifyRequest): Promise<Principal> {
  const token = bearer(request)
  if (token) {
    if (API_KEY_PATTERN.test(token)) return resolveApiKey(request, token)
    return resolveSession(request, token, 'bearer')
  }
  const cookie = request.cookies?.[SESSION_COOKIE]
  if (cookie) return resolveSession(request, cookie, 'cookie')
  throw unauthorized()
}

/** Any authenticated principal (user session or tenant API key). */
export async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  request.principal = await resolvePrincipal(request)
}

/** Interactive user session only (account, tenant list, invitations, key management). */
export async function authenticateUser(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const p = await resolvePrincipal(request)
  if (p.type !== 'user') throw forbidden('This endpoint requires a user session')
  request.principal = p
}

export function requireUser(request: FastifyRequest): UserPrincipal {
  const p = request.principal
  if (!p || p.type !== 'user') throw unauthorized()
  return p
}
