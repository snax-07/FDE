import type { ExecutionTarget } from "@/features/shared/types"
import type { ConnectorStatus } from "@/features/connectors/types"

export type AgentStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED"

export type ExecutionPolicy = {
  timeoutMs: number
  maxRetries: number
  maxConcurrentRuns: number
  maxInputChars: number
  maxOutputTokens: number
}

export type AgentHealth = {
  state: "HEALTHY" | "DEGRADED" | "FAILING" | "NO_DATA" | "AWAITING_CONNECTOR"
  reason: string
}

export type AgentListItem = {
  id: string
  name: string
  slug: string
  description: string | null
  status: AgentStatus
  executionTarget: ExecutionTarget
  publishedVersion: number | null
  capabilities: string[]
  connector: { id: string; name: string; status: string } | null
  runCount: number
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export type AgentVersion = {
  version: number
  instructions: string
  modelName: string
  modelProvider: string
  provider: { id: string; name: string } | null
  temperature: number | null
  isPublished: boolean
  changeNote: string | null
  createdAt: string
}

export type AgentDetail = Omit<AgentListItem, "runCount" | "connector"> & {
  connector: { id: string; name: string; status: ConnectorStatus; lastSeenAt: string | null } | null
  executionPolicy: ExecutionPolicy
  latestVersion: number | null
  archivedAt: string | null
  published: {
    version: number
    instructions: string
    modelName: string
    modelProvider: string
    provider: { id: string; name: string; type: string; status: string } | null
    temperature: number | null
    createdAt: string
  } | null
  stats: { last7d: Record<string, number>; avgLatencyMs: number | null; tokens: { prompt: number; completion: number } }
  health: AgentHealth
}

/** Body shared by create-agent and add-version. */
export type AgentVersionInput = {
  instructions: string
  providerId?: string | null
  modelName: string
  temperature?: number
  changeNote?: string
}

export type CreateAgentInput = {
  name: string
  description?: string
  executionTarget: ExecutionTarget
  connectorId?: string | null
  capabilities?: string[]
  executionPolicy?: Partial<ExecutionPolicy>
  config: AgentVersionInput
}

export type UpdateAgentInput = Partial<Omit<CreateAgentInput, "config">>

export type AgentAction = "pause" | "resume" | "archive"

export type AgentFilters = {
  page?: number
  pageSize?: number
  q?: string
  status?: AgentStatus
}
