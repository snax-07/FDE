import type { JobHandler, JobType } from '../../application/ports/job-queue'

const handlers = new Map<JobType, JobHandler>()

export function registerJobHandler(type: JobType, handler: JobHandler) {
  handlers.set(type, handler)
}

export function getJobHandler(type: string): JobHandler | undefined {
  return handlers.get(type as JobType)
}
