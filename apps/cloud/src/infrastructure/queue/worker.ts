import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import ENV from '../../config/env'
import logger from '../../config/logger'
import { prisma } from '../database/client'
import { metrics } from '../observability/metrics'
import { claimJobs, completeJob, deferJob, DeferError, failJob } from './job-queue'
import { getJobHandler } from './queue-registry'
import type { ClaimedJob } from '../../application/ports/job-queue'

export type MaintenanceTask = { name: string; everyMs: number; run: () => Promise<void> }

/**
 * Polling worker. Bounded concurrency (WORKER_CONCURRENCY) gives natural
 * backpressure: it never claims more jobs than it has free slots.
 */
export class Worker {
  readonly id = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`
  private running = false
  private active = new Set<Promise<void>>()
  private timer: NodeJS.Timeout | null = null
  private maintenanceTimers: NodeJS.Timeout[] = []
  private processed = 0
  private failed = 0

  constructor(private maintenance: MaintenanceTask[] = []) {}

  async start() {
    this.running = true
    await prisma.workerHeartbeat.upsert({
      where: { id: this.id },
      create: { id: this.id, hostname: hostname() },
      update: { lastBeatAt: new Date() },
    })
    for (const task of this.maintenance) {
      const t = setInterval(() => {
        task.run().catch((err) => logger.error({ err, task: task.name }, 'maintenance task failed'))
      }, task.everyMs)
      t.unref()
      this.maintenanceTimers.push(t)
    }
    logger.info({ workerId: this.id, concurrency: ENV.WORKER_CONCURRENCY }, 'worker started')
    this.loop()
  }

  private loop = async () => {
    if (!this.running) return
    try {
      const free = ENV.WORKER_CONCURRENCY - this.active.size
      if (free > 0) {
        const jobs = await claimJobs(this.id, free)
        for (const job of jobs) this.track(this.execute(job))
      }
      await prisma.workerHeartbeat.update({
        where: { id: this.id },
        data: { lastBeatAt: new Date(), processed: this.processed, failed: this.failed },
      })
    } catch (err) {
      logger.error({ err }, 'worker poll failed')
    }
    if (this.running) {
      this.timer = setTimeout(this.loop, ENV.WORKER_POLL_MS)
    }
  }

  /** Process whatever is due right now and wait for it (used by tests). */
  async drain(maxRounds = 20) {
    for (let i = 0; i < maxRounds; i++) {
      const jobs = await claimJobs(this.id, ENV.WORKER_CONCURRENCY)
      if (jobs.length === 0 && this.active.size === 0) return
      for (const job of jobs) this.track(this.execute(job))
      await Promise.all(this.active)
    }
  }

  private track(p: Promise<void>) {
    this.active.add(p)
    // `p.finally(...)` returns a *new* promise that rejects whenever p does.
    // Nothing awaits that one, so a throw inside execute()'s own catch block
    // (completeJob/failJob failing, for instance) became an unhandled rejection
    // and took the whole process down. Swallow it here; execute() already logs.
    void p.catch(() => undefined).finally(() => this.active.delete(p))
  }

  private async execute(job: ClaimedJob) {
    const started = performance.now()
    const log = logger.child({ jobId: job.id, jobType: job.type, tenantId: job.tenantId, attempt: job.attempts })
    const handler = getJobHandler(job.type)
    try {
      if (!handler) throw Object.assign(new Error(`No handler for job type ${job.type}`), { retryable: false })
      const result = await handler(job)
      const ms = Math.round(performance.now() - started)
      await completeJob(job, this.id, result, ms)
      this.processed++
      metrics.inc('jobs_processed_total', { type: job.type, outcome: 'succeeded' })
      metrics.observe('job_duration_ms', ms, { type: job.type })
    } catch (err) {
      const ms = Math.round(performance.now() - started)
      if (err instanceof DeferError) {
        await deferJob(job, this.id, err.delayMs, err.message)
        metrics.inc('jobs_processed_total', { type: job.type, outcome: 'deferred' })
        return
      }
      const retryable = (err as { retryable?: boolean }).retryable !== false
      const outcome = await failJob(job, this.id, err as Error, ms, retryable)
      this.failed++
      metrics.inc('jobs_processed_total', { type: job.type, outcome: outcome.toLowerCase() })
      log.warn({ err: { message: (err as Error).message }, outcome }, 'job failed')
    }
  }

  async stop() {
    this.running = false
    if (this.timer) clearTimeout(this.timer)
    this.maintenanceTimers.forEach(clearInterval)
    await Promise.allSettled([...this.active])
    await prisma.workerHeartbeat.delete({ where: { id: this.id } }).catch(() => undefined)
    logger.info({ workerId: this.id }, 'worker stopped')
  }
}
