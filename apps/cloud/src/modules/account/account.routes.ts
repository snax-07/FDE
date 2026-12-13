import type { FastifyInstance } from 'fastify'
import { prisma } from '../../infrastructure/database/client'
import { authenticateUser, requireUser } from '../../http/middleware/authentication'
import { idParams, parse } from '../../http/validation'
import { requestMeta } from '../../http/request-meta'
import { updateProfileSchema } from '../../http/schemas/v1/auth.schema'
import { notFound } from '../../domain/errors'
import { audit } from '../audit/audit.service'
import { publicUser } from '../auth/auth.service'

export default async function accountRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticateUser)

  app.patch('/profile', async (request) => {
    const p = requireUser(request)
    const { displayName } = parse(updateProfileSchema, request.body)
    const user = await prisma.user.update({ where: { id: p.userId }, data: { displayName } })
    await audit({ action: 'account.profile.updated', actorId: p.userId, ip: request.ip, requestId: String(request.id) })
    return { data: publicUser(user) }
  })

  app.get('/sessions', async (request) => {
    const p = requireUser(request)
    const sessions = await prisma.session.findMany({
      where: { userId: p.userId, revokedAt: null, expiresAt: { gt: new Date() }, idleExpiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      take: 50,
    })
    return { data: sessions.map((s) => ({ ...s, current: s.id === p.sessionId })) }
  })

  app.delete('/sessions/:id', async (request) => {
    const p = requireUser(request)
    const { id } = parse(idParams, request.params)
    const r = await prisma.session.updateMany({ where: { id, userId: p.userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'user_revoked' } })
    if (r.count === 0) throw notFound('Session')
    await audit({ action: 'account.session.revoked', actorId: p.userId, entityType: 'Session', entityId: id, ...requestMeta(request) })
    return { data: { revoked: true } }
  })

  app.post('/sessions/revoke-others', async (request) => {
    const p = requireUser(request)
    const r = await prisma.session.updateMany({ where: { userId: p.userId, revokedAt: null, id: { not: p.sessionId } }, data: { revokedAt: new Date(), revokedReason: 'user_revoked_others' } })
    await audit({ action: 'account.sessions.revoked_others', actorId: p.userId, metadata: { count: r.count }, ip: request.ip, requestId: String(request.id) })
    return { data: { revoked: r.count } }
  })

  app.get('/login-history', async (request) => {
    const p = requireUser(request)
    const rows = await prisma.loginAttempt.findMany({
      where: { userId: p.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, success: true, reason: true, ip: true, userAgent: true, createdAt: true },
    })
    return { data: rows }
  })
}
