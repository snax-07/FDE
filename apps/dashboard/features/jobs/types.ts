export type JobStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "RETRYING" | "DEAD" | "CANCELLED"

export type Job = {
  id: string
  type: string
  status: JobStatus
  attempts: number
  maxAttempts: number
  nextRunAt: string | null
  lastError: string | null
  payload: Record<string, unknown> | null
  result: Record<string, unknown> | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  attemptsLog: Array<{ attemptNo: number; error: string | null; durationMs: number | null; finishedAt: string | null }>
}

export type JobFilters = { page?: number; pageSize?: number; status?: JobStatus; type?: string }
export type JobAction = "retry" | "cancel"
