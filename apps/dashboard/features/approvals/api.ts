import { api } from "@/lib/api/client"
import { tenantPath } from "@/features/shared/types"
import type { Approval, ApprovalDecision, ApprovalStatus } from "./types"

export const approvalsApi = {
  list: (t: string, status?: ApprovalStatus): Promise<Approval[]> =>
    api<Approval[]>(`${tenantPath(t)}/approvals`, { query: { status } }),

  /** Approving enqueues workflow.advance; rejecting stops the workflow. */
  decide: (t: string, id: string, decision: ApprovalDecision, note?: string): Promise<Approval> =>
    api<Approval>(`${tenantPath(t)}/approvals/${id}/decision`, { method: "POST", body: { decision, note } }),
}
