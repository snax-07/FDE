/**
 * Agent service — wrappers around /tenants/:id/agents endpoints.
 */
import { api, apiList } from "@/lib/api/client"
import type { Agent, AgentVersion, Run } from "@/lib/api/types"

export type { Agent, AgentVersion, Run }

export type ListAgentsOptions = {
  page?: number
  pageSize?: number
  status?: string
  search?: string
}

export type CreateAgentInput = {
  name: string
  description?: string | null
  executionTarget?: "CLOUD" | "EDGE"
  connectorId?: string | null
  capabilities?: string[]
}

export type UpdateAgentInput = {
  name?: string
  description?: string | null
  status?: string
  connectorId?: string | null
  capabilities?: string[]
}

export async function listAgents(tenantId: string, opts: ListAgentsOptions = {}) {
  return apiList<Agent>(`/tenants/${encodeURIComponent(tenantId)}/agents`, { query: opts })
}

export async function getAgent(tenantId: string, agentId: string): Promise<Agent> {
  return api<Agent>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}`)
}

export async function createAgent(tenantId: string, input: CreateAgentInput): Promise<Agent> {
  return api<Agent>(`/tenants/${encodeURIComponent(tenantId)}/agents`, {
    method: "POST",
    body: input,
  })
}

export async function updateAgent(tenantId: string, agentId: string, input: UpdateAgentInput): Promise<Agent> {
  return api<Agent>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}`, {
    method: "PATCH",
    body: input,
  })
}

export async function deleteAgent(tenantId: string, agentId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}`, { method: "DELETE" })
}

export async function publishAgent(tenantId: string, agentId: string): Promise<Agent> {
  return api<Agent>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}/publish`, {
    method: "POST",
  })
}

export async function listAgentVersions(tenantId: string, agentId: string) {
  return apiList<AgentVersion>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}/versions`)
}

export async function listAgentRuns(tenantId: string, agentId: string, opts: { page?: number; pageSize?: number } = {}) {
  return apiList<Run>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}/runs`, { query: opts })
}

export async function triggerAgentRun(
  tenantId: string,
  agentId: string,
  input: { prompt: string; context?: Record<string, unknown>; idempotencyKey?: string },
): Promise<Run> {
  return api<Run>(`/tenants/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}/runs`, {
    method: "POST",
    body: input,
  })
}

// Backwards compat used by old TenantWorkspace
export const agentService = {
  list: listAgents,
  get: getAgent,
  create: createAgent,
  update: updateAgent,
  delete: deleteAgent,
  publish: publishAgent,
  runs: listAgentRuns,
}
