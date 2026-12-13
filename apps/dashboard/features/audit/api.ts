import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { AuditEntry, AuditFilters, ChainVerification } from "./types"

export const auditApi = {
  list: (t: string, filters: AuditFilters = {}): Promise<Paged<AuditEntry>> =>
    apiList<AuditEntry>(`${tenantPath(t)}/audit-logs`, { query: filters }),

  /** Recomputes every hash in the chain and reports the first mismatch. */
  verify: (t: string): Promise<ChainVerification> =>
    api<ChainVerification>(`${tenantPath(t)}/audit-logs/verify`, { method: "POST" }),
}
