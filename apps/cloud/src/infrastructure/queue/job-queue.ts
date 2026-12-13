import { Prisma } from '@prisma/client'
import { prisma, type DbOrTx } from '../database/client'
import ENV from '../../config/env'
import { tooManyRequests } from '../../domain/errors'
import type { ClaimedJob, EnqueueInput } from '../../application/ports/job-queue'

/**
 * Durable job queue on the `Job` table.
 *  - Claiming uses `FOR UPDATE SKIP LOCKED`, so many workers can poll safely.
 *  - A claimed job holds a lease (`lockedUntil`); a crashed worker's jobs are
 *    re-claimed after the lease expires (at-least-once delivery). Handlers are
 *    therefore written to be idempotent.
 *  - Every job carries its tenantId, so tenant context survives the hop.
 *  - Per-tenant queue depth is capped (queue-flooding protection).
 */
export const JOB_LEASE_MS = 5 * 60 * 1000

export async function enqueue(input: EnqueueInput, db: DbOrTx = prisma): Promise<{ id: string; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await db.job.findUnique({
      where: { tenantId_idempotencyKey: { tenantId: input.tenantId, idempotencyKey: input.idempotencyKey } },
      select: { id: true },
    })
    if (existing) return { id: existing.id, deduplicated: true }
  }
  const depth = await db.job.count({ where: { tenantId: input.tenantId, status: { in: ['QUEUED', 'RETRYING'] } } })
  if (depth >= ENV.MAX_QUEUED_JOBS_PER_TENANT) {
    throw tooManyRequests('This tenant has too many queued jobs; try again later', 'QUEUE_FULL')
  }
  const job = await db.job.create({
    data: {
      tenantId: input.tenantId,
      type: input.type,
      payload: input.payload,
      idempotencyKey: input.idempotencyKey,
      nextRunAt: input.runAt ?? null,
      maxAttempts: input.maxAttempts ?? 5,
    },
    select: { id: true },
  })
  return { id: job.id, deduplicated: false }
}

export async function claimJobs(workerId: string, limit: number): Promise<ClaimedJob[]> {
  const rows = await prisma.$queryRaw<ClaimedJob[]>`
    UPDATE "Job" j SET
      status = 'RUNNING',
      "lockedBy" = ${workerId},
      "lockedUntil" = now() + (${JOB_LEASE_MS} || ' milliseconds')::interval,
      attempts = j.attempts + 1,
      "startedAt" = COALESCE(j."startedAt", now())
    WHERE j.id IN (
      SELECT id FROM "Job"
      WHERE (status IN ('QUEUED', 'RETRYING') AND ("nextRunAt" IS NULL OR "nextRunAt" <= now()))
         OR (status = 'RUNNING' AND "lockedUntil" < now())
      ORDER BY "createdAt"
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING j.id, j."tenantId", j.type, j.payload, j.attempts, j."maxAttempts"`
  return rows
}

export async function completeJob(job: ClaimedJob, workerId: string, result: Prisma.InputJsonValue | void, durationMs: number) {
  await prisma.$transaction([
    prisma.job.updateMany({
      where: { id: job.id, lockedBy: workerId },
      data: { status: 'SUCCEEDED', result: result ?? Prisma.JsonNull, finishedAt: new Date(), lockedBy: null, lockedUntil: null, lastError: null },
    }),
    prisma.jobAttempt.upsert({
      where: { jobId_attemptNo: { jobId: job.id, attemptNo: job.attempts } },
      create: { jobId: job.id, attemptNo: job.attempts, durationMs, finishedAt: new Date() },
      update: { durationMs, finishedAt: new Date() },
    }),
  ])
}

/** Exponential backoff with jitter: 2^n seconds, capped at 5 minutes. */
export function backoffMs(attempt: number): number {
  const base = Math.min(300_000, 1000 * 2 ** attempt)
  return Math.round(base / 2 + Math.random() * (base / 2))
}

export async function failJob(job: ClaimedJob, workerId: string, error: Error, durationMs: number, retryable = true): Promise<'RETRYING' | 'DEAD'> {
  const dead = !retryable || job.attempts >= job.maxAttempts
  const message = error.message.slice(0, 2000)
  await prisma.$transaction([
    prisma.job.updateMany({
      where: { id: job.id, lockedBy: workerId },
      data: dead
        ? { status: 'DEAD', lastError: message, finishedAt: new Date(), lockedBy: null, lockedUntil: null }
        : { status: 'RETRYING', lastError: message, nextRunAt: new Date(Date.now() + backoffMs(job.attempts)), lockedBy: null, lockedUntil: null },
    }),
    prisma.jobAttempt.upsert({
      where: { jobId_attemptNo: { jobId: job.id, attemptNo: job.attempts } },
      create: { jobId: job.id, attemptNo: job.attempts, error: message, durationMs, finishedAt: new Date() },
      update: { error: message, durationMs, finishedAt: new Date() },
    }),
  ])
  return dead ? 'DEAD' : 'RETRYING'
}

/** Error type handlers throw to signal "do not retry". */
export class NonRetryableError extends Error {
  readonly retryable = false
}

/** Thrown by handlers that cannot proceed *yet* (concurrency limit, open circuit). Does not consume an attempt. */
export class DeferError extends Error {
  constructor(message: string, public readonly delayMs: number) {
    super(message)
  }
}

export async function deferJob(job: ClaimedJob, workerId: string, delayMs: number, reason: string) {
  await prisma.job.updateMany({
    where: { id: job.id, lockedBy: workerId },
    data: { status: 'RETRYING', attempts: { decrement: 1 }, nextRunAt: new Date(Date.now() + delayMs), lastError: `Deferred: ${reason}`.slice(0, 500), lockedBy: null, lockedUntil: null },
  })
}
