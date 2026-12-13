import type { Prisma } from '@prisma/client'

export type JobType = 'agent_run.execute' | 'workflow.advance' | 'tenant.maintenance'

export type EnqueueInput = {
  tenantId: string
  type: JobType
  payload: Prisma.InputJsonValue
  idempotencyKey?: string
  runAt?: Date
  maxAttempts?: number
}

export type ClaimedJob = {
  id: string
  tenantId: string
  type: JobType
  payload: Prisma.JsonValue
  attempts: number
  maxAttempts: number
}

export type JobHandler = (job: ClaimedJob) => Promise<Prisma.InputJsonValue | void>
