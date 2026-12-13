export type ExecutionStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_FOR_APPROVAL"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELLED"
  | "TIMED_OUT"

/** WAITING_FOR_APPROVAL is deliberately not terminal — a person can still move it. */
export const TERMINAL_EXECUTION_STATUSES: ReadonlySet<ExecutionStatus> = new Set<ExecutionStatus>([
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
  "TIMED_OUT",
])

export const isTerminalExecution = (s: ExecutionStatus) => TERMINAL_EXECUTION_STATUSES.has(s)

export type Execution = {
  id: string
  status: ExecutionStatus
  workflow: { id: string; name: string }
  workflowVersion: number
  triggeredBy: { email: string; displayName: string | null } | null
  error: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export type ExecutionStep = {
  id: string
  stepKey: string
  stepType: string
  position: number
  status: string
  agentRunId: string | null
  error: string | null
  output: unknown
  startedAt: string | null
  finishedAt: string | null
}

export type ExecutionApproval = {
  id: string
  requestedFor: string
  reason: string
  status: string
  decisionNote: string | null
  decidedAt: string | null
  expiresAt: string | null
  requestedPayload: { description?: string | null; previousOutputs?: Record<string, string> } | null
  decidedBy: { email: string; displayName: string | null } | null
}

export type ExecutionDetail = Execution & {
  input: { prompt?: string } | null
  output: { text?: string; steps?: Record<string, string> } | null
  steps: ExecutionStep[]
  approvals: ExecutionApproval[]
}

export type ExecutionFilters = {
  page?: number
  pageSize?: number
  status?: ExecutionStatus
  workflowId?: string
}
