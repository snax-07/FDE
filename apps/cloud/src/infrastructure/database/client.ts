import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import ENV from '../../config/env'
import logger from '../../config/logger'

const adapter = new PrismaPg({
  connectionString: ENV.DATABASE_URL,
  max: ENV.DATABASE_POOL_MAX,
  // Serverless Postgres (Neon, Supabase, Aurora Serverless) suspends an idle
  // compute and takes seconds to wake. A fixed 5s budget meant the first
  // request after an idle period failed instead of waiting out the cold start,
  // so this is configurable and defaults high enough to absorb one.
  connectionTimeoutMillis: ENV.DATABASE_CONNECT_TIMEOUT_MS,
  idleTimeoutMillis: ENV.DATABASE_IDLE_TIMEOUT_MS,
  // Hard cap on any single statement so a runaway query cannot pin a connection.
  statement_timeout: ENV.DATABASE_STATEMENT_TIMEOUT_MS,
  // Idle TCP sockets are silently dropped by NAT gateways and by serverless
  // Postgres proxies, with no FIN. Without keepalive the pool keeps handing out
  // a dead socket and the first query on it fails with "Connection terminated
  // unexpectedly".
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  // Prisma stores DateTime as UTC in `timestamp without time zone` columns; raw
  // SQL using now() must therefore run in UTC too, whatever the server default.
  options: '-c TimeZone=UTC',
})

/**
 * True for failures that happened while *acquiring* a connection, i.e. before
 * any statement reached the server. Retrying those is safe even for writes,
 * because nothing was executed. Anything that fails mid-statement is
 * deliberately excluded — a retried write could apply twice.
 */
function isConnectionAcquisitionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return (
    message.includes('Connection terminated due to connection timeout') ||
    message.includes('timeout exceeded when trying to connect') ||
    message.includes('Timed out fetching a new connection from the connection pool')
  )
}

const base = new PrismaClient({
  adapter,
  // Applies to every $transaction call, so individual call sites do not each
  // have to remember to pass a budget.
  transactionOptions: {
    timeout: ENV.DATABASE_TRANSACTION_TIMEOUT_MS,
    maxWait: ENV.DATABASE_TRANSACTION_MAX_WAIT_MS,
  },
})

/**
 * One cold start should cost a slow request, not a failed one. Only acquisition
 * failures are retried (see above), and only a bounded number of times.
 */
export const prisma = base.$extends({
  query: {
    async $allOperations({ args, query }) {
      let lastError: unknown
      for (let attempt = 0; attempt <= ENV.DATABASE_CONNECT_RETRIES; attempt++) {
        try {
          return await query(args)
        } catch (err) {
          if (!isConnectionAcquisitionError(err)) throw err
          lastError = err
          if (attempt === ENV.DATABASE_CONNECT_RETRIES) break
          logger.warn({ attempt: attempt + 1 }, 'database connection timed out; retrying')
          await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt))
        }
      }
      throw lastError
    },
  },
}) as unknown as PrismaClient

export type Db = typeof prisma
export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]
export type DbOrTx = Db | Tx

export async function pingDatabase(): Promise<number> {
  const started = performance.now()
  await prisma.$queryRawUnsafe('SELECT 1')
  return Math.round(performance.now() - started)
}

/**
 * Opens one connection at boot so the cold start is paid before the first user
 * request rather than by it. Never throws: an unreachable database at boot is
 * reported by /health/ready, and a process that refuses to start cannot report
 * anything at all.
 */
export async function warmUpDatabase(): Promise<boolean> {
  const attempts = ENV.DATABASE_CONNECT_RETRIES + 1
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const ms = await pingDatabase()
      logger.info({ ms, attempt }, 'database ready')
      return true
    } catch (err) {
      if (attempt === attempts) {
        logger.error({ err }, 'database is not reachable at boot; the API will serve 503 until it is')
        return false
      }
      logger.warn({ attempt, of: attempts }, 'database not ready yet; retrying')
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt))
    }
  }
  return false
}
