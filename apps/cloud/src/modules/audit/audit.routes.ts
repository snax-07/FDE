import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { pageArgs, pageMeta, paginationQuery, parse } from '../../http/validation'
import { verifyAuditChain } from './audit.service'

const filters = z.object({
  action: z.string().max(80).optional(),
  actorId: z.string().uuid().optional(),
  outcome: z.enum(['SUCCESS', 'FAILURE', 'DENIED']).optional(),
  entityType: z.string().max(60).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})

export default async function auditRoutes(app: FastifyInstance) {
  app.get('/:tenantId/audit-logs', { preHandler: tenantGuard('AUDIT_READ') }, async (request) => {
    const ctx = requireTenant(request)
    const p = parse(paginationQuery, request.query)
    const f = parse(filters, request.query)
    const where: Prisma.AuditLogWhereInput = {
      tenantId: ctx.tenantId,
      ...(f.action ? { action: { startsWith: f.action } } : {}),
      ...(f.actorId ? { actorId: f.actorId } : {}),
      ...(f.outcome ? { outcome: f.outcome } : {}),
      ...(f.entityType ? { entityType: f.entityType } : {}),
      ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({ where, orderBy: { seq: p.order }, ...pageArgs(p), include: { actor: { select: { id: true, email: true, displayName: true } } } }),
      prisma.auditLog.count({ where }),
    ])
    return {
      data: rows.map((r) => ({ id: r.id, seq: r.seq, action: r.action, outcome: r.outcome, actor: r.actor, actorType: r.actorType, apiKeyId: r.apiKeyId, entityType: r.entityType, entityId: r.entityId, metadata: r.metadata, ip: r.ip, userAgent: r.userAgent, requestId: r.requestId, hash: r.hash, createdAt: r.createdAt })),
      meta: pageMeta(p, total),
    }
  })

  app.post('/:tenantId/audit-logs/verify', { preHandler: tenantGuard('AUDIT_READ'), config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    return { data: await verifyAuditChain(requireTenant(request).tenantId) }
  })
}
