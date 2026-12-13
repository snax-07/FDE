import type { AgentStatus } from "@/features/agents/types"

export type ConnectorStatus = "PENDING" | "ONLINE" | "OFFLINE" | "REVOKED"

export type Connector = {
  id: string
  name: string
  description: string | null
  status: ConnectorStatus
  version: string | null
  hostname: string | null
  os: string | null
  arch: string | null
  capabilities: string[]
  keyFingerprint: string | null
  registeredAt: string | null
  enrollmentExpiresAt: string | null
  enrollmentPending: boolean
  configVersion: number
  config: Record<string, unknown> | null
  lastSeenAt: string | null
  lastIp: string | null
  createdAt: string
  revokedAt: string | null
  agentCount?: number
}

export type ConnectorHeartbeat = {
  id: string
  createdAt: string
  latencyMs: number | null
  cpuPercent: number | null
  memoryMb: number | null
  activeRuns: number | null
  status: string
}

export type ConnectorDetail = Connector & {
  heartbeats: ConnectorHeartbeat[]
  agents: Array<{ id: string; name: string; status: AgentStatus }>
  runCounts: Record<string, number>
}

/** Returned once, at creation or regeneration. The token is never readable again. */
export type Enrollment = { enrollmentToken: string; enrollmentExpiresAt: string }

export type CreateConnectorInput = { name: string; description?: string }
export type UpdateConnectorInput = {
  name?: string
  description?: string | null
  config?: Record<string, unknown>
}

export type ConnectorFilters = { page?: number; pageSize?: number; q?: string }
