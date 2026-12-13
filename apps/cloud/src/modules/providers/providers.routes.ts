import type { FastifyInstance } from 'fastify'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { parse, tenantIdParams } from '../../http/validation'
import * as svc from './providers.service'

export default async function providerRoutes(app: FastifyInstance) {
  app.get('/:tenantId/providers', { preHandler: tenantGuard('PROVIDER_READ') }, async (request) => {
    return { data: await svc.listProviders(requireTenant(request)) }
  })

  app.post('/:tenantId/providers', { preHandler: tenantGuard('PROVIDER_MANAGE') }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createProvider(requireTenant(request), parse(svc.createProviderSchema, request.body)) })
  })

  app.get('/:tenantId/providers/:id', { preHandler: tenantGuard('PROVIDER_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const p = await svc.getProvider(requireTenant(request), id)
    return { data: svc.serializeProvider(p) }
  })

  app.patch('/:tenantId/providers/:id', { preHandler: tenantGuard('PROVIDER_MANAGE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateProvider(requireTenant(request), id, parse(svc.updateProviderSchema, request.body)) }
  })

  app.delete('/:tenantId/providers/:id', { preHandler: tenantGuard('PROVIDER_MANAGE') }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.deleteProvider(requireTenant(request), id)
    return reply.status(204).send()
  })

  app.post('/:tenantId/providers/:id/test', { preHandler: tenantGuard('PROVIDER_MANAGE'), config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.testProvider(requireTenant(request), id) }
  })

  app.get('/:tenantId/secrets', { preHandler: tenantGuard('SECRET_METADATA_READ') }, async (request) => {
    return { data: await svc.listSecrets(requireTenant(request)) }
  })
}
