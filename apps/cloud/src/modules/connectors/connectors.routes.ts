import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { requireConnector, verifyConnectorRequest } from '../../http/middleware/connector-auth'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import * as svc from './connectors.service'

/** Management API under /api/v1/tenants/:tenantId (users / API keys). */
export async function connectorManagementRoutes(app: FastifyInstance) {
  app.get('/:tenantId/connectors', { preHandler: tenantGuard('CONNECTOR_READ') }, async (request) => {
    return svc.listConnectors(requireTenant(request), parse(paginationQuery, request.query))
  })
  app.post('/:tenantId/connectors', { preHandler: tenantGuard('CONNECTOR_CREATE') }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createConnector(requireTenant(request), parse(svc.createConnectorSchema, request.body)) })
  })
  app.get('/:tenantId/connectors/:id', { preHandler: tenantGuard('CONNECTOR_READ') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.getConnector(requireTenant(request), id) }
  })
  app.patch('/:tenantId/connectors/:id', { preHandler: tenantGuard('CONNECTOR_UPDATE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateConnector(requireTenant(request), id, parse(svc.updateConnectorSchema, request.body)) }
  })
  app.post('/:tenantId/connectors/:id/enrollment-token', { preHandler: tenantGuard('CONNECTOR_UPDATE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.regenerateEnrollment(requireTenant(request), id) }
  })
  app.post('/:tenantId/connectors/:id/revoke', { preHandler: tenantGuard('CONNECTOR_REVOKE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.revokeConnector(requireTenant(request), id) }
  })
}

const runParams = z.object({ runId: z.string().uuid() })

/**
 * Machine API under /api/v1/connector, used by Edge Connectors. Registration is
 * authenticated by a one-time enrollment token; everything else by Ed25519
 * request signatures (see connector-auth.ts and RESCURE.md Part 7).
 */
export async function connectorMachineRoutes(app: FastifyInstance) {
  // Keep the exact raw body: the signature covers its SHA-256.
  app.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 1_048_576 }, (request, body, done) => {
    request.rawBody = body as string
    if (!body) return done(null, {})
    try {
      done(null, JSON.parse(body as string))
    } catch {
      done(Object.assign(new Error('Malformed JSON'), { statusCode: 400 }), undefined)
    }
  })

  app.post('/register', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.registerConnector(parse(svc.registerSchema, request.body), request.ip, String(request.id)) })
  })

  const signed = { preHandler: verifyConnectorRequest, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }

  app.post('/heartbeat', signed, async (request) => {
    return { data: await svc.recordHeartbeat(requireConnector(request), parse(svc.heartbeatSchema, request.body), request.ip) }
  })
  app.get('/config', signed, async (request) => {
    return { data: await svc.connectorConfig(requireConnector(request)) }
  })
  app.post('/runs/claim', signed, async (request) => {
    const { max } = parse(z.object({ max: z.number().int().min(1).max(20).default(1) }), request.body)
    return { data: await svc.claimRuns(requireConnector(request), max) }
  })
  app.post('/runs/:runId/lease', signed, async (request) => {
    const { runId } = parse(runParams, request.params)
    return { data: await svc.extendLease(requireConnector(request), runId) }
  })
  app.post('/runs/:runId/logs', signed, async (request) => {
    const { runId } = parse(runParams, request.params)
    return { data: await svc.appendConnectorLogs(requireConnector(request), runId, parse(svc.runLogsSchema, request.body)) }
  })
  app.post('/runs/:runId/complete', signed, async (request) => {
    const { runId } = parse(runParams, request.params)
    return { data: await svc.completeRun(requireConnector(request), runId, parse(svc.completeRunSchema, request.body)) }
  })
  app.post('/keys/rotate', signed, async (request) => {
    return { data: await svc.rotateKey(requireConnector(request), parse(svc.rotateKeySchema, request.body), request.ip) }
  })
}
