import ENV from './config/env'
import logger from './config/logger'
import { buildApp } from './app'
import { createWorker } from './bootstrap/register-workers'
import { prisma, warmUpDatabase } from './infrastructure/database/client'
import { closeRedis } from './infrastructure/cache/redis-client'

// Both the rate limiter and the credential-stuffing guard key on `request.ip`.
// Behind a load balancer with TRUST_PROXY=false every request looks like one
// client (one bad actor can lock out the whole platform); with TRUST_PROXY=true
// in front of a proxy that does not *overwrite* X-Forwarded-For, a client can
// forge its own address and walk around every per-IP limit. Exactly one of the
// two has to be true for the deployment, so say so loudly at boot.
if (ENV.NODE_ENV === 'production' && !ENV.TRUST_PROXY) {
  logger.warn(
    'TRUST_PROXY is false in production: per-IP rate limiting and brute-force protection will see the ' +
      'load balancer address instead of the client. Set TRUST_PROXY=true only if the proxy in front of this ' +
      'process overwrites X-Forwarded-For.',
  )
}

const app = await buildApp()
const worker = ENV.RUN_WORKER_IN_PROCESS ? createWorker() : null

let shuttingDown = false

/**
 * Runs one teardown step under its own timeout and its own catch. A step that
 * throws or never settles must not be able to stop the steps after it — or the
 * process.exit() at the end — because a process that survives its own shutdown
 * keeps the listening socket and makes the next start fail with EADDRINUSE.
 */
async function closeStep(name: string, fn: () => Promise<unknown>, timeoutMs: number) {
  let timer: NodeJS.Timeout | undefined
  try {
    await Promise.race([
      fn(),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} did not finish within ${timeoutMs} ms`)), timeoutMs)
        timer.unref()
      }),
    ])
  } catch (err) {
    logger.warn({ err, step: name }, 'shutdown step failed; continuing')
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function shutdown(signal: string, exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal, graceMs: ENV.SHUTDOWN_GRACE_MS }, 'shutting down')

  // Deliberately NOT unref'd: an unref'd timer does not hold the event loop
  // open, so it is not a guarantee of anything. This one is the hard deadline.
  const force = setTimeout(() => {
    logger.error({ signal }, 'graceful shutdown exceeded its grace period; exiting now')
    process.exit(exitCode || 1)
  }, ENV.SHUTDOWN_GRACE_MS)

  const deadline = Date.now() + ENV.SHUTDOWN_GRACE_MS
  const left = () => Math.max(250, deadline - Date.now())

  await closeStep('http', () => app.close(), left()) // stop accepting connections, finish in-flight requests
  await closeStep('worker', async () => worker?.stop(), left()) // unfinished jobs are re-claimed after lease expiry
  await closeStep('database', () => prisma.$disconnect(), left())
  await closeStep('redis', () => closeRedis(), left())

  clearTimeout(force)
  logger.info({ signal }, 'shutdown complete')
  process.exit(exitCode)
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    // A second Ctrl+C means "I am done waiting": leave immediately instead of
    // sitting on the port while the first shutdown drains.
    if (shuttingDown) {
      logger.warn({ signal }, 'second signal received; exiting immediately')
      process.exit(1)
    }
    void shutdown(signal)
  })
}

// Without these, a single stray rejection anywhere kills the process with a raw
// stack trace on stderr and no log line — which looks exactly like "the app
// shut down on its own". Log the cause, then leave through the normal path so
// the HTTP server and the database pool are released cleanly.
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection')
  void shutdown('unhandledRejection', 1)
})
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception')
  void shutdown('uncaughtException', 1)
})

/**
 * In development the file watcher force-kills the previous process after 5 s
 * and starts this one straight away, so the old listening socket can still be
 * held for a moment. Retrying the bind for a few seconds turns that race into a
 * short pause instead of a crash. Production binds once and fails loudly.
 */
async function listen() {
  const deadline = Date.now() + ENV.PORT_BIND_RETRY_MS
  for (;;) {
    try {
      return await app.listen({ host: ENV.HOST, port: ENV.PORT })
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE' || Date.now() >= deadline) throw err
      logger.warn({ port: ENV.PORT }, 'port still held by the previous process; retrying')
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
}

try {
  if (!shuttingDown) {
    // Pay the database cold start here rather than inside the first user request.
    await warmUpDatabase()
    await listen()
    await worker?.start()
  }
} catch (err) {
  if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    logger.fatal(
      { port: ENV.PORT, host: ENV.HOST },
      `port ${ENV.PORT} is already in use: another instance is still running. ` +
        `Find it with "lsof -ti tcp:${ENV.PORT}" (kill it with "lsof -ti tcp:${ENV.PORT} | xargs kill"), or set PORT to a free port.`,
    )
  } else {
    logger.fatal({ err }, 'failed to start')
  }
  process.exit(1)
}
