import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import * as svc from './workflows.service'

export default async function workflowRoutes(app: FastifyInstance) {
  app.get('/:tenantId/workflows', { preHandler: tenantGuard('WORKFLOW_READ') }, async (request) => {
    const { status } = parse(z.object({ status: z.enum(['DRAFT', 'ACTIVE', 'DISABLED', 'ARCHIVED']).optional() }), request.query)
    return svc.listWorkflows(requireTenant(request), parse(paginationQuery, request.query), status)
  })

  app.post('/:tenantId/workflows', { preHandler: tenantGuard('WORKFLOW_CREATE') }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createWorkflow(requireTenant(request), parse(svc.createWorkflowSchema, request.body)) })
  })

  app.get('/:tenantId/workflows/:id', { preHandler: tenantGuard('WORKFLOW_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.getWorkflow(requireTenant(request), id) }
  })

  app.patch('/:tenantId/workflows/:id', { preHandler: tenantGuard('WORKFLOW_UPDATE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateWorkflow(requireTenant(request), id, parse(svc.updateWorkflowSchema, request.body)) }
  })

  for (const [action, status] of [['activate', 'ACTIVE'], ['disable', 'DISABLED'], ['archive', 'ARCHIVED']] as const) {
    app.post(`/:tenantId/workflows/:id/${action}`, { preHandler: tenantGuard(status === 'ARCHIVED' ? 'WORKFLOW_DELETE' : 'WORKFLOW_UPDATE') }, async (request) => {
      const { id } = parse(tenantIdParams, request.params)
      return { data: await svc.setWorkflowStatus(requireTenant(request), id, status) }
    })
  }

  app.post('/:tenantId/workflows/:id/executions', { preHandler: tenantGuard('WORKFLOW_EXECUTE'), config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    const body = parse(svc.executeSchema, request.body)
    const headerKey = request.headers['idempotency-key']
    if (!body.idempotencyKey && typeof headerKey === 'string') body.idempotencyKey = parse(svc.executeSchema.shape.idempotencyKey, headerKey)
    const { execution, deduplicated } = await svc.executeWorkflow(requireTenant(request), id, body)
    return reply.status(deduplicated ? 200 : 202).send({ data: execution, meta: { deduplicated } })
  })

  app.get('/:tenantId/workflow-executions', { preHandler: tenantGuard('WORKFLOW_READ') }, async (request) => {
    const { workflowId } = parse(z.object({ workflowId: z.string().uuid().optional() }), request.query)
    return svc.listExecutions(requireTenant(request), parse(paginationQuery, request.query), workflowId)
  })

  app.get('/:tenantId/workflow-executions/:id', { preHandler: tenantGuard('WORKFLOW_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.getExecution(requireTenant(request), id) }
  })

  app.post('/:tenantId/workflow-executions/:id/cancel', { preHandler: tenantGuard('WORKFLOW_EXECUTE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.cancelExecution(requireTenant(request), id) }
  })

  app.get('/:tenantId/approvals', { preHandler: tenantGuard('WORKFLOW_READ') }, async (request) => {
    const { status } = parse(z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED']).optional() }), request.query)
    return { data: await svc.listApprovals(requireTenant(request), status) }
  })

  app.post('/:tenantId/approvals/:id/decision', { preHandler: tenantGuard('WORKFLOW_APPROVE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const body = parse(z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().max(500).optional() }), request.body)
    await svc.decideApproval(requireTenant(request), id, body.decision, body.note)
    return { data: { decided: body.decision } }
  })
}
