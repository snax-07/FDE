import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../infrastructure/database/client'
import { authenticateUser, requireUser } from '../../http/middleware/authentication'
import { idParams, parse } from '../../http/validation'
import { notFound } from '../../domain/errors'

export default async function notificationRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticateUser)

  app.get('/', async (request) => {
    const p = requireUser(request)
    const { unread } = parse(z.object({ unread: z.enum(['true', 'false']).optional() }), request.query)
    // Only notifications for tenants the user still belongs to (or tenant-less ones).
    const memberTenantIds = (await prisma.tenantMembership.findMany({ where: { userId: p.userId, status: 'ACTIVE' }, select: { tenantId: true } })).map((m) => m.tenantId)
    const where = { userId: p.userId, OR: [{ tenantId: null }, { tenantId: { in: memberTenantIds } }], ...(unread === 'true' ? { readAt: null } : {}) }
    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ])
    return { data: rows, meta: { unread: unreadCount } }
  })

  app.post('/:id/read', async (request) => {
    const p = requireUser(request)
    const { id } = parse(idParams, request.params)
    const r = await prisma.notification.updateMany({ where: { id, userId: p.userId, readAt: null }, data: { readAt: new Date() } })
    if (r.count === 0 && !(await prisma.notification.findFirst({ where: { id, userId: p.userId }, select: { id: true } }))) throw notFound('Notification')
    return { data: { read: true } }
  })

  app.post('/read-all', async (request) => {
    const p = requireUser(request)
    const r = await prisma.notification.updateMany({ where: { userId: p.userId, readAt: null }, data: { readAt: new Date() } })
    return { data: { updated: r.count } }
  })
}
