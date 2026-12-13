import { tenantScope } from "@/features/shared/types"
import type { WorkflowFilters } from "./types"

export const workflowKeys = {
  all: (t: string) => [...tenantScope(t), "workflows"] as const,
  list: (t: string, filters?: WorkflowFilters) => [...workflowKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...workflowKeys.all(t), "detail", id] as const,
}
