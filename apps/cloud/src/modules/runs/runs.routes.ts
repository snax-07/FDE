import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import * as svc from './runs.service'

export default async function runRoutes(app: FastifyInstance) {
  app.post('/:tenantId/agents/:id/runs', { preHandler: tenantGuard('RUN_CREATE'), config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    const body = parse(svc.createRunSchema, request.body)
    const headerKey = request.headers['idempotency-key']
    if (!body.idempotencyKey && typeof headerKey === 'string') body.idempotencyKey = parse(svc.createRunSchema.shape.idempotencyKey, headerKey)
    const { run, deduplicated } = await svc.createRun(requireTenant(request), id, body)
    return reply.status(deduplicated ? 200 : 202).send({ data: svc.serializeRun(run), meta: { deduplicated } })
  })

  app.get('/:tenantId/runs', { preHandler: tenantGuard('RUN_READ') }, async (request) => {
    return svc.listRuns(requireTenant(request), parse(paginationQuery, request.query), parse(svc.listRunsQuery, request.query))
  })

  app.get('/:tenantId/runs/:id', { preHandler: tenantGuard('RUN_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.getRun(requireTenant(request), id) }
  })

  app.get('/:tenantId/runs/:id/logs', { preHandler: tenantGuard('RUN_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const q = parse(z.object({ afterSeq: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(500).default(200) }), request.query)
    return svc.getRunLogs(requireTenant(request), id, q.afterSeq, q.limit)
  })

  app.post('/:tenantId/runs/:id/cancel', { preHandler: tenantGuard('RUN_CANCEL') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.cancelRun(requireTenant(request), id) }
  })
}
