import type { FastifyInstance } from 'fastify'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { parse, tenantIdParams } from '../../http/validation'
import * as svc from './api-keys.service'

export default async function apiKeyRoutes(app: FastifyInstance) {
  app.get('/:tenantId/api-keys', { preHandler: tenantGuard('API_KEY_READ') }, async (request) => ({ data: await svc.listApiKeys(requireTenant(request)) }))
  app.post('/:tenantId/api-keys', { preHandler: tenantGuard('API_KEY_CREATE'), config: { rateLimit: { max: 20, timeWindow: '1 hour' } } }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createApiKey(requireTenant(request), parse(svc.createApiKeySchema, request.body)) })
  })
  app.delete('/:tenantId/api-keys/:id', { preHandler: tenantGuard('API_KEY_REVOKE') }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.revokeApiKey(requireTenant(request), id)
    return reply.status(204).send()
  })
}
