/** Standalone worker process (production: run separately from the API and scale independently). */
import ENV from './config/env'
import logger from './config/logger'
import { createWorker } from './bootstrap/register-workers'
import { prisma } from './infrastructure/database/client'

const worker = createWorker()
let shuttingDown = false

async function shutdown(signal: string, exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'worker shutting down')

  // Ref'd: the hard deadline, so a job that never returns cannot keep this
  // process (and its database connections) alive indefinitely.
  const force = setTimeout(() => {
    logger.error({ signal }, 'worker shutdown exceeded its grace period; exiting now')
    process.exit(exitCode || 1)
  }, ENV.SHUTDOWN_GRACE_MS)

  // In-flight jobs are left to their lease: another worker re-claims them once
  // it expires, so a slow stop is never worth hanging on to.
  await worker.stop().catch((err) => logger.warn({ err }, 'worker stop failed; continuing'))
  await prisma.$disconnect().catch((err) => logger.warn({ err }, 'database disconnect failed; continuing'))

  clearTimeout(force)
  logger.info({ signal }, 'worker shutdown complete')
  process.exit(exitCode)
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (shuttingDown) {
      logger.warn({ signal }, 'second signal received; exiting immediately')
      process.exit(1)
    }
    void shutdown(signal)
  })
}

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection')
  void shutdown('unhandledRejection', 1)
})
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception')
  void shutdown('uncaughtException', 1)
})

try {
  if (!shuttingDown) await worker.start()
} catch (err) {
  logger.fatal({ err }, 'worker failed to start')
  process.exit(1)
}
