import type { ExecutionTarget } from "@/features/shared/types"

export type RunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_FOR_APPROVAL"
  | "SUCCEEDED"
  | "FAILED"
  | "TIMED_OUT"
  | "CANCELLED"

/** A run in one of these will never change again, so polling can stop. */
export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set<RunStatus>([
  "SUCCEEDED",
  "FAILED",
  "TIMED_OUT",
  "CANCELLED",
])

export const isTerminalRun = (status: RunStatus) => TERMINAL_RUN_STATUSES.has(status)

export type Run = {
  id: string
  status: RunStatus
  executionTarget: ExecutionTarget
  agent: { id: string; name?: string }
  agentVersion: number | null
  model: string | null
  modelProvider: string | null
  connector: { id: string; name?: string } | null
  initiatedBy: { id: string; email?: string; displayName?: string | null }
  input: { prompt?: string; context?: Record<string, unknown> } | null
  output: { text?: string } | null
  error: string | null
  errorCode: string | null
  attempt: number
  promptTokens: number | null
  completionTokens: number | null
  llmLatencyMs: number | null
  totalLatencyMs: number | null
  workflowExecutionId: string | null
  idempotencyKey: string | null
  cancelRequestedAt: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export type RunDetail = Run & {
  spans: Array<{
    id: string
    name: string
    startedAt: string
    durationMs: number | null
    status: string
    attributes: Record<string, unknown> | null
  }>
}

export type RunLog = {
  seq: number
  level: "DEBUG" | "INFO" | "WARN" | "ERROR"
  source: string
  message: string
  data: Record<string, unknown> | null
  createdAt: string
}

/** Meta returned alongside a page of log lines. */
export type RunLogPage = { runStatus: RunStatus; nextAfterSeq: number }

export type RunFilters = {
  page?: number
  pageSize?: number
  status?: RunStatus
  agentId?: string
  executionTarget?: ExecutionTarget
  q?: string
}

export type CreateRunInput = {
  input: { prompt: string; context?: Record<string, unknown> }
  idempotencyKey?: string
}
