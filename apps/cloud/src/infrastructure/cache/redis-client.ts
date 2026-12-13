import { Redis } from 'ioredis'
import ENV from '../../config/env'
import logger from '../../config/logger'

/**
 * Optional Redis connection. Used as the distributed store for rate limiting.
 * Correctness never depends on Redis: when it is not configured, the API falls
 * back to per-process limits (acceptable for a single local instance only).
 */
let client: Redis | null = null

export function getRedis(): Redis | null {
  if (!ENV.REDIS_URL) return null
  if (!client) {
    client = new Redis(ENV.REDIS_URL, {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
    })
    client.on('error', (err) => logger.warn({ err: { message: err.message } }, 'redis error'))
  }
  return client
}

export async function pingRedis(): Promise<number | null> {
  const r = getRedis()
  if (!r) return null
  const started = performance.now()
  await r.ping()
  return Math.round(performance.now() - started)
}

export async function closeRedis() {
  if (client) {
    await client.quit().catch(() => undefined)
    client = null
  }
}
