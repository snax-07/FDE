import { tenantScope } from "@/features/shared/types"
import type { ExecutionFilters } from "./types"

export const executionKeys = {
  all: (t: string) => [...tenantScope(t), "executions"] as const,
  list: (t: string, filters?: ExecutionFilters) => [...executionKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...executionKeys.all(t), "detail", id] as const,
}
