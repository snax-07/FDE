import { tenantScope } from "@/features/shared/types"
import type { AuditFilters } from "./types"

export const auditKeys = {
  all: (t: string) => [...tenantScope(t), "audit"] as const,
  list: (t: string, filters?: AuditFilters) => [...auditKeys.all(t), "list", filters ?? null] as const,
}
