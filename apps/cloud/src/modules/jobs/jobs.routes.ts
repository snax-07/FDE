import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { pageArgs, pageMeta, paginationQuery, parse, tenantIdParams } from '../../http/validation'
import { conflict, notFound } from '../../domain/errors'
import { audit, fromCtx } from '../audit/audit.service'

const statuses = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'RETRYING', 'DEAD', 'CANCELLED'] as const

export default async function jobRoutes(app: FastifyInstance) {
  app.get('/:tenantId/jobs', { preHandler: tenantGuard('JOB_READ') }, async (request) => {
    const ctx = requireTenant(request)
    const p = parse(paginationQuery, request.query)
    const { status, type } = parse(z.object({ status: z.enum(statuses).optional(), type: z.string().max(60).optional() }), request.query)
    const where: Prisma.JobWhereInput = { tenantId: ctx.tenantId, ...(status ? { status } : {}), ...(type ? { type } : {}) }
    const [rows, total, counts] = await Promise.all([
      prisma.job.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(p), include: { attemptsLog: { orderBy: { attemptNo: 'asc' } } } }),
      prisma.job.count({ where }),
      prisma.job.groupBy({ by: ['status'], where: { tenantId: ctx.tenantId }, _count: true }),
    ])
    return {
      data: rows.map((j) => ({ id: j.id, type: j.type, status: j.status, attempts: j.attempts, maxAttempts: j.maxAttempts, nextRunAt: j.nextRunAt, lastError: j.lastError, payload: j.payload, result: j.result, createdAt: j.createdAt, startedAt: j.startedAt, finishedAt: j.finishedAt, attemptsLog: j.attemptsLog })),
      meta: { ...pageMeta(p, total), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) },
    }
  })

  app.post('/:tenantId/jobs/:id/retry', { preHandler: tenantGuard('JOB_MANAGE') }, async (request) => {
    const ctx = requireTenant(request)
    const { id } = parse(tenantIdParams, request.params)
    const job = await prisma.job.findFirst({ where: { id, tenantId: ctx.tenantId } })
    if (!job) throw notFound('Job')
    if (job.status !== 'DEAD' && job.status !== 'FAILED') throw conflict('Only dead or failed jobs can be retried')
    await prisma.job.update({ where: { id }, data: { status: 'QUEUED', attempts: 0, nextRunAt: null, lastError: null, finishedAt: null } })
    await audit(fromCtx(ctx, 'job.retried', { entityType: 'Job', entityId: id, metadata: { type: job.type } }))
    return { data: { retried: true } }
  })

  app.post('/:tenantId/jobs/:id/cancel', { preHandler: tenantGuard('JOB_MANAGE') }, async (request) => {
    const ctx = requireTenant(request)
    const { id } = parse(tenantIdParams, request.params)
    const r = await prisma.job.updateMany({ where: { id, tenantId: ctx.tenantId, status: { in: ['QUEUED', 'RETRYING'] } }, data: { status: 'CANCELLED', finishedAt: new Date() } })
    if (r.count === 0) throw conflict('Only queued or retrying jobs can be cancelled')
    await audit(fromCtx(ctx, 'job.cancelled', { entityType: 'Job', entityId: id }))
    return { data: { cancelled: true } }
  })
}
