import type { RunStatus } from "@/features/runs/types"

export type TenantSummary = { id: string; name: string; slug: string; status: string }

export type TenantListItem = TenantSummary & {
  description: string | null
  industry: string | null
  createdAt: string
  role: { key: string; name: string }
  memberCount: number
  agentCount: number
}

export type Tenant = TenantSummary & {
  description: string | null
  industry: string | null
  createdAt: string
  archivedAt: string | null
  role: { key: string; name: string } | null
  /** Server-confirmed permission set for the caller. The UI gates on this. */
  permissions: string[]
}

export type TenantOverview = {
  agents: Record<string, number>
  runsLast24h: Record<string, number>
  connectors: Record<string, number>
  members: number
  pendingInvitations: number
  pendingApprovals: number
  jobs: Record<string, number>
  recentRuns: Array<{
    id: string
    status: RunStatus
    createdAt: string
    finishedAt: string | null
    totalLatencyMs: number | null
    agent: { id: string; name: string }
  }>
}

export type SystemHealth = {
  status: "operational" | "degraded" | "down"
  checkedAt: string
  api: { startedAt: string; uptimeSeconds: number; nodeVersion: string; env: string }
  dependencies: Record<string, { ok: boolean; latencyMs?: number | null; error?: string; configured?: boolean }>
  /** `workers.alive === 0` is why queued runs never start. */
  workers: {
    alive: number
    instances: Array<{ id: string; hostname: string; startedAt: string; lastBeatAt: string; processed: number; failed: number }>
  }
  queue: { counts: Record<string, number>; oldestQueuedAgeSeconds: number | null }
  connectors: Record<string, number>
  providers: Array<{
    id: string
    name: string
    type: string
    status: string
    isEnabled: boolean
    lastError: string | null
    circuitOpenUntil: string | null
  }>
}

export type TenantSettings = Record<
  string,
  { value: number; default: number; description: string; overridden: boolean }
>

export type CreateTenantInput = { name: string; slug?: string; description?: string; industry?: string }
export type UpdateTenantInput = { name?: string; description?: string | null; industry?: string | null }
export type TenantLifecycleInput = { action: "archive" | "restore"; confirmSlug?: string }
