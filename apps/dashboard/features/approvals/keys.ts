import { tenantScope } from "@/features/shared/types"
import type { ApprovalStatus } from "./types"

export const approvalKeys = {
  all: (t: string) => [...tenantScope(t), "approvals"] as const,
  list: (t: string, status?: ApprovalStatus | null) => [...approvalKeys.all(t), "list", status ?? null] as const,
}
