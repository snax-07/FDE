import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticateUser, requireUser } from '../../http/middleware/authentication'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { parse } from '../../http/validation'
import { requestMeta } from '../../http/request-meta'
import * as svc from './tenants.service'

export default async function tenantRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: authenticateUser }, async (request) => {
    return { data: await svc.listTenantsForUser(requireUser(request).userId) }
  })

  app.post('/', { preHandler: authenticateUser, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (request, reply) => {
    const input = parse(svc.createTenantSchema, request.body)
    const tenant = await svc.createTenant(requireUser(request).userId, input, requestMeta(request))
    return reply.status(201).send({ data: tenant })
  })

  app.get('/:tenantId', { preHandler: tenantGuard('TENANT_READ'), config: { allowInactiveTenant: true } }, async (request) => {
    return { data: await svc.getTenant(requireTenant(request)) }
  })

  app.get('/:tenantId/overview', { preHandler: tenantGuard('TENANT_READ') }, async (request) => {
    return { data: await svc.tenantOverview(requireTenant(request)) }
  })

  app.patch('/:tenantId', { preHandler: tenantGuard('TENANT_UPDATE') }, async (request) => {
    return { data: await svc.updateTenant(requireTenant(request), parse(svc.updateTenantSchema, request.body)) }
  })

  app.post('/:tenantId/archive', { preHandler: tenantGuard('TENANT_DELETE') }, async (request) => {
    const { confirmSlug } = parse(z.object({ confirmSlug: z.string().max(60) }), request.body)
    return { data: await svc.archiveTenant(requireTenant(request), confirmSlug) }
  })

  app.post('/:tenantId/restore', { preHandler: tenantGuard('TENANT_DELETE'), config: { allowInactiveTenant: true } }, async (request) => {
    return { data: await svc.restoreTenant(requireTenant(request)) }
  })

  app.get('/:tenantId/settings', { preHandler: tenantGuard('TENANT_READ') }, async (request) => {
    return { data: await svc.getSettings(requireTenant(request).tenantId) }
  })

  app.put('/:tenantId/settings', { preHandler: tenantGuard('TENANT_SETTINGS_MANAGE') }, async (request) => {
    return { data: await svc.updateSettings(requireTenant(request), parse(svc.updateSettingsSchema, request.body)) }
  })
}
