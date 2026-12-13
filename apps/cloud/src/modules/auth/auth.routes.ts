import type { FastifyInstance } from 'fastify'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { authenticateUser, requireUser } from '../../http/middleware/authentication'
import { parse } from '../../http/validation'
import { clearSessionCookies, requestMeta, setSessionCookies } from '../../http/request-meta'
import {
  changePasswordSchema,
  emailOnlySchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from '../../http/schemas/v1/auth.schema'
import * as auth from './auth.service'
import { canCreateTenants } from '../tenants/tenants.service'

export default async function authRoutes(app: FastifyInstance) {
  /** Strict per-IP limit on credential endpoints (on top of the global limit). */
  const authRateLimit = { rateLimit: { max: ENV.RATE_LIMIT_AUTH_PER_MIN, timeWindow: '1 minute' } }
  app.post('/register', { config: authRateLimit }, async (request, reply) => {
    const input = parse(registerSchema, request.body)
    await auth.register(input, requestMeta(request))
    return reply.status(202).send({
      data: { status: 'accepted', message: 'If this email can be registered, the account is ready. Check your inbox to verify it, then sign in.' },
    })
  })

  app.post('/verify-email', { config: authRateLimit }, async (request) => {
    const { token } = parse(tokenSchema, request.body)
    await auth.verifyEmail(token, requestMeta(request))
    return { data: { verified: true } }
  })

  app.post('/verify-email/resend', { config: authRateLimit }, async (request, reply) => {
    const { email } = parse(emailOnlySchema, request.body)
    await auth.resendVerification(email)
    return reply.status(202).send({ data: { status: 'accepted' } })
  })

  app.post('/login', { config: authRateLimit }, async (request, reply) => {
    const input = parse(loginSchema, request.body)
    const { session, user } = await auth.login(input, requestMeta(request))
    if (input.mode === 'token') {
      return { data: { user, accessToken: session.token, tokenType: 'Bearer', expiresAt: session.expiresAt } }
    }
    setSessionCookies(reply, session.token, session.csrfToken, session.expiresAt)
    return { data: { user, csrfToken: session.csrfToken, expiresAt: session.expiresAt } }
  })

  app.post('/logout', { preHandler: authenticateUser }, async (request, reply) => {
    const p = requireUser(request)
    await auth.logout(p.sessionId, p.userId, requestMeta(request))
    clearSessionCookies(reply)
    return { data: { signedOut: true } }
  })

  app.get('/me', { preHandler: authenticateUser }, async (request) => {
    const p = requireUser(request)
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: p.userId },
      include: {
        memberships: {
          where: { status: 'ACTIVE', tenant: { status: { in: ['ACTIVE', 'SUSPENDED', 'ARCHIVED'] } } },
          orderBy: { joinedAt: 'asc' },
          include: { tenant: { select: { id: true, name: true, slug: true, status: true } }, role: { select: { key: true, name: true } } },
        },
      },
    })
    return {
      data: {
        user: auth.publicUser(user),
        canCreateTenants: canCreateTenants(user as any),
        tenantCreationPolicy: ENV.TENANT_CREATION_POLICY,
        memberships: user.memberships.map((m) => ({ tenant: m.tenant, role: m.role, joinedAt: m.joinedAt })),
        session: { id: p.sessionId, via: p.via },
      },
    }
  })

  app.post('/password/forgot', { config: authRateLimit }, async (request, reply) => {
    const { email } = parse(emailOnlySchema, request.body)
    await auth.requestPasswordReset(email, requestMeta(request))
    return reply.status(202).send({ data: { status: 'accepted', message: 'If the account exists, reset instructions were sent.' } })
  })

  app.post('/password/reset', { config: authRateLimit }, async (request) => {
    const { token, password } = parse(resetPasswordSchema, request.body)
    await auth.resetPassword(token, password, requestMeta(request))
    return { data: { reset: true } }
  })

  app.post('/password/change', { preHandler: authenticateUser, config: authRateLimit }, async (request) => {
    const p = requireUser(request)
    const input = parse(changePasswordSchema, request.body)
    await auth.changePassword(p.userId, p.sessionId, input.currentPassword, input.newPassword, requestMeta(request))
    return { data: { changed: true, otherSessionsRevoked: true } }
  })
}
