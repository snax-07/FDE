import { tenantScope } from "@/features/shared/types"
import type { JobFilters } from "./types"

export const jobKeys = {
  all: (t: string) => [...tenantScope(t), "jobs"] as const,
  list: (t: string, filters?: JobFilters) => [...jobKeys.all(t), "list", filters ?? null] as const,
}
