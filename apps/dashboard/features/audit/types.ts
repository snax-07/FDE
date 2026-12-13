export type AuditOutcome = "SUCCESS" | "FAILURE" | "DENIED"

export type AuditEntry = {
  id: string
  /** Position in the hash chain. Gaps mean rows were removed. */
  seq: number
  action: string
  outcome: AuditOutcome
  actor: { id: string; email: string; displayName: string | null } | null
  actorType: string
  apiKeyId: string | null
  entityType: string | null
  entityId: string | null
  metadata: Record<string, unknown> | null
  ip: string | null
  userAgent: string | null
  requestId: string | null
  /** sha256(previous hash + this row). Recomputed by the verify endpoint. */
  hash: string
  createdAt: string
}

export type AuditFilters = {
  page?: number
  pageSize?: number
  action?: string
  outcome?: AuditOutcome
  entityType?: string
  entityId?: string
  from?: string
  to?: string
  order?: "asc" | "desc"
}

export type ChainVerification = { ok: boolean; checked: number; brokenAtSeq?: number }
