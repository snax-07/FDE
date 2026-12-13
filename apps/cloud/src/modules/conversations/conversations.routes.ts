import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import * as svc from './conversations.service'

export default async function conversationRoutes(app: FastifyInstance) {
  // Reading your own threads needs no permission beyond tenant membership;
  // seeing other people's is gated inside the service on CONVERSATION_READ_ALL.
  app.get('/:tenantId/conversations', { preHandler: tenantGuard() }, async (request) => {
    return svc.listConversations(requireTenant(request), parse(paginationQuery, request.query), parse(svc.listConversationsQuery, request.query))
  })

  app.post('/:tenantId/conversations', { preHandler: tenantGuard('AGENT_READ'), config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createConversation(requireTenant(request), parse(svc.createConversationSchema, request.body)) })
  })

  app.get('/:tenantId/conversations/:id', { preHandler: tenantGuard() }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const { limit } = parse(z.object({ limit: z.coerce.number().int().min(1).max(500).default(200) }), request.query)
    return { data: await svc.getConversation(requireTenant(request), id, limit) }
  })

  app.patch('/:tenantId/conversations/:id', { preHandler: tenantGuard() }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateConversation(requireTenant(request), id, parse(svc.updateConversationSchema, request.body)) }
  })

  app.delete('/:tenantId/conversations/:id', { preHandler: tenantGuard() }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.deleteConversation(requireTenant(request), id)
    return reply.status(204).send()
  })

  /** Incremental poll for an open thread: pass the newest message id you hold. */
  app.get('/:tenantId/conversations/:id/messages', { preHandler: tenantGuard(), config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const q = parse(z.object({ after: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }), request.query)
    return svc.getMessages(requireTenant(request), id, q.after, q.limit)
  })

  app.post('/:tenantId/conversations/:id/messages', { preHandler: tenantGuard('RUN_CREATE'), config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    const body = parse(svc.sendMessageSchema, request.body)
    const headerKey = request.headers['idempotency-key']
    if (!body.idempotencyKey && typeof headerKey === 'string') body.idempotencyKey = parse(svc.sendMessageSchema.shape.idempotencyKey, headerKey)
    return reply.status(202).send({ data: await svc.sendMessage(requireTenant(request), id, body) })
  })
}
