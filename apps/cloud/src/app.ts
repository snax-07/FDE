import fastify, { LogController, type FastifyInstance } from 'fastify'
import ENV from './config/env'
import { loggerOptions } from './config/logger'
import { genReqId } from './http/middleware/request-id'
import { registerErrorHandler } from './http/middleware/error-handler'
import { registerPlugins } from './bootstrap/register-plugins'
import registerRoutes from './bootstrap/register-routes'
import { registerHandlers } from './bootstrap/register-workers'
import { metrics } from './infrastructure/observability/metrics'

/**
 * Builds the HTTP application without listening, so tests can drive it with
 * `app.inject()` against a real database.
 */
export async function buildApp(): Promise<FastifyInstance> {
  const app = fastify({
    logger: loggerOptions,
    genReqId,
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: 'requestId', disableRequestLogging: ENV.NODE_ENV === 'test' }),
    trustProxy: ENV.TRUST_PROXY,
    bodyLimit: ENV.BODY_LIMIT_BYTES,
    requestTimeout: ENV.REQUEST_TIMEOUT_MS,
    connectionTimeout: ENV.REQUEST_TIMEOUT_MS + 5_000,
    keepAliveTimeout: 65_000,
    // Fastify's default ('idle') closes idle keep-alive sockets but waits for
    // in-flight requests, so one slow request can hold close() for as long as
    // REQUEST_TIMEOUT_MS. Production wants that drain; a dev restart does not —
    // waiting there just means the watcher kills us mid-shutdown.
    forceCloseConnections: ENV.NODE_ENV === 'production' ? 'idle' : true,
    routerOptions: { maxParamLength: 200 },
  })

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-Id', request.id)
    reply.header('Cache-Control', 'no-store')
  })
  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions.url ?? 'unmatched'
    metrics.inc('http_requests_total', { method: request.method, route, status: `${Math.floor(reply.statusCode / 100)}xx` })
    metrics.observe('http_request_duration_ms', reply.elapsedTime, { method: request.method, route })
  })

  registerErrorHandler(app)
  await registerPlugins(app)
  await registerRoutes(app)
  registerHandlers()
  return app
}
