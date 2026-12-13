export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "CANCELLED"
export type ApprovalDecision = "APPROVED" | "REJECTED"

export type Approval = {
  id: string
  requestedFor: string
  reason: string
  status: ApprovalStatus
  decisionNote: string | null
  decidedAt: string | null
  expiresAt: string | null
  createdAt: string
  requestedPayload: { description?: string | null; previousOutputs?: Record<string, string> } | null
  decidedBy: { email: string; displayName: string | null } | null
  workflowExecution: { id: string; workflow: { id: string; name: string } } | null
}

export type DecideApprovalInput = { id: string; decision: ApprovalDecision; note?: string }
