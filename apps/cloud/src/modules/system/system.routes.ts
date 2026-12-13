import type { FastifyInstance } from 'fastify'
import { prisma, pingDatabase } from '../../infrastructure/database/client'
import { pingRedis } from '../../infrastructure/cache/redis-client'
import { metrics } from '../../infrastructure/observability/metrics'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { safeEqual } from '../../infrastructure/crypto/tokens'
import { notFound } from '../../domain/errors'
import ENV from '../../config/env'

const startedAt = new Date()

async function dependencyStatus() {
  const checks: Record<string, { ok: boolean; latencyMs?: number | null; error?: string; configured?: boolean }> = {}
  try {
    checks.database = { ok: true, latencyMs: await pingDatabase() }
  } catch {
    checks.database = { ok: false, error: 'unreachable' }
  }
  if (ENV.REDIS_URL) {
    try {
      checks.redis = { ok: true, latencyMs: await pingRedis(), configured: true }
    } catch {
      checks.redis = { ok: false, error: 'unreachable', configured: true }
    }
  } else checks.redis = { ok: true, configured: false }
  return checks
}

/** Unauthenticated liveness/readiness for load balancers and orchestrators. */
export async function healthRoutes(app: FastifyInstance) {
  app.get('/health/live', { config: { rateLimit: false } }, async () => ({ status: 'ok' }))

  app.get('/health/ready', { config: { rateLimit: false } }, async (_request, reply) => {
    const checks = await dependencyStatus()
    const ok = Object.values(checks).every((c) => c.ok)
    return reply.status(ok ? 200 : 503).send({ status: ok ? 'ready' : 'not_ready', checks })
  })

  app.get('/metrics', { config: { rateLimit: false } }, async (request, reply) => {
    if (!ENV.METRICS_TOKEN) throw notFound('Route')
    const auth = request.headers.authorization ?? ''
    if (!safeEqual(auth, `Bearer ${ENV.METRICS_TOKEN}`)) return reply.status(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Metrics token required', requestId: String(request.id) } })
    const [queued, dead, online] = await Promise.all([
      prisma.job.count({ where: { status: { in: ['QUEUED', 'RETRYING'] } } }),
      prisma.job.count({ where: { status: 'DEAD' } }),
      prisma.edgeConnector.count({ where: { status: 'ONLINE' } }),
    ])
    metrics.set('job_queue_depth', queued)
    metrics.set('jobs_dead', dead)
    metrics.set('connectors_online', online)
    return reply.type('text/plain; version=0.0.4').send(metrics.render())
  })
}

/** Tenant-scoped system health for the dashboard. */
export async function tenantSystemRoutes(app: FastifyInstance) {
  app.get('/:tenantId/system/health', { preHandler: tenantGuard('TENANT_READ') }, async (request) => {
    const ctx = requireTenant(request)
    const workerCutoff = new Date(Date.now() - Math.max(30_000, ENV.WORKER_POLL_MS * 10))
    const [checks, workers, queue, connectors, providers, oldestQueued] = await Promise.all([
      dependencyStatus(),
      prisma.workerHeartbeat.findMany({ where: { lastBeatAt: { gt: workerCutoff } }, select: { id: true, hostname: true, startedAt: true, lastBeatAt: true, processed: true, failed: true } }),
      prisma.job.groupBy({ by: ['status'], where: { tenantId: ctx.tenantId, status: { in: ['QUEUED', 'RETRYING', 'RUNNING', 'DEAD'] } }, _count: true }),
      prisma.edgeConnector.groupBy({ by: ['status'], where: { tenantId: ctx.tenantId }, _count: true }),
      prisma.modelProvider.findMany({ where: { tenantId: ctx.tenantId }, select: { id: true, name: true, type: true, status: true, isEnabled: true, lastCheckedAt: true, lastError: true, circuitOpenUntil: true } }),
      prisma.job.findFirst({ where: { tenantId: ctx.tenantId, status: { in: ['QUEUED', 'RETRYING'] } }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    ])
    const queueCounts = Object.fromEntries(queue.map((q) => [q.status, q._count]))
    const degraded = !checks.database.ok || !checks.redis.ok || workers.length === 0 || providers.some((p) => p.isEnabled && p.status === 'FAILING')
    return {
      data: {
        status: !checks.database.ok ? 'down' : degraded ? 'degraded' : 'operational',
        checkedAt: new Date(),
        api: { startedAt, uptimeSeconds: Math.round(process.uptime()), nodeVersion: process.version, env: ENV.NODE_ENV },
        dependencies: checks,
        workers: { alive: workers.length, instances: workers.map((w) => ({ ...w, id: w.id.split(':').slice(0, 2).join(':') })) },
        queue: { counts: queueCounts, oldestQueuedAgeSeconds: oldestQueued ? Math.round((Date.now() - oldestQueued.createdAt.getTime()) / 1000) : null },
        connectors: Object.fromEntries(connectors.map((c) => [c.status, c._count])),
        providers,
      },
    }
  })
}
