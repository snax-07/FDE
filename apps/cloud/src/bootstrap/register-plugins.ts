import type { FastifyInstance } from 'fastify'
import fastifyCors from '@fastify/cors'
import fastifyCookie from '@fastify/cookie'
import fastifyHelmet from '@fastify/helmet'
import fastifyRateLimit from '@fastify/rate-limit'
import ENV from '../config/env'
import { getRedis } from '../infrastructure/cache/redis-client'
import { allowedOrigins } from '../http/middleware/authentication'
import { metrics } from '../infrastructure/observability/metrics'

export async function registerPlugins(app: FastifyInstance) {
  // JSON API: no HTML is served, so the CSP can be maximally strict.
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: ENV.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  })

  const origins = allowedOrigins()
  await app.register(fastifyCors, {
    origin: (origin, cb) => cb(null, !origin || origins.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id', 'Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 600,
  })

  await app.register(fastifyCookie, { secret: ENV.COOKIE_SECRET })

  const redis = getRedis()
  await app.register(fastifyRateLimit, {
    global: true,
    max: ENV.RATE_LIMIT_GLOBAL_PER_MIN,
    timeWindow: '1 minute',
    ...(redis ? { redis, nameSpace: 'forgeops-rl:' } : {}),
    // Fail open on store errors (availability) but count them; edge/CDN limits remain.
    skipOnError: true,
    keyGenerator: (request) => request.ip,
    onExceeded: () => metrics.inc('security_events_total', { kind: 'rate_limited' }),
  })
}
