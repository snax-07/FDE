import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import * as svc from './agents.service'

export default async function agentRoutes(app: FastifyInstance) {
  app.get('/:tenantId/agents', { preHandler: tenantGuard('AGENT_READ') }, async (request) => {
    return svc.listAgents(requireTenant(request), parse(paginationQuery, request.query), parse(svc.listAgentsQuery, request.query))
  })

  app.post('/:tenantId/agents', { preHandler: tenantGuard('AGENT_CREATE') }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createAgent(requireTenant(request), parse(svc.createAgentSchema, request.body)) })
  })

  app.get('/:tenantId/agents/:id', { preHandler: tenantGuard('AGENT_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.getAgent(requireTenant(request), id) }
  })

  app.patch('/:tenantId/agents/:id', { preHandler: tenantGuard('AGENT_UPDATE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateAgent(requireTenant(request), id, parse(svc.updateAgentSchema, request.body)) }
  })

  app.get('/:tenantId/agents/:id/versions', { preHandler: tenantGuard('AGENT_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.listVersions(requireTenant(request), id) }
  })

  app.post('/:tenantId/agents/:id/versions', { preHandler: tenantGuard('AGENT_UPDATE') }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    return reply.status(201).send({ data: await svc.createVersion(requireTenant(request), id, parse(svc.versionConfigSchema, request.body)) })
  })

  app.post('/:tenantId/agents/:id/publish', { preHandler: tenantGuard('AGENT_PUBLISH') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const { version } = parse(z.object({ version: z.number().int().positive() }), request.body)
    return { data: await svc.publishVersion(requireTenant(request), id, version) }
  })

  for (const action of ['pause', 'resume', 'archive'] as const) {
    app.post(`/:tenantId/agents/:id/${action}`, { preHandler: tenantGuard(action === 'archive' ? 'AGENT_DELETE' : 'AGENT_UPDATE') }, async (request) => {
      const { id } = parse(tenantIdParams, request.params)
      return { data: await svc.setAgentStatus(requireTenant(request), id, action) }
    })
  }
}
