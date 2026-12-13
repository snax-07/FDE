import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type {
  AgentAction,
  AgentDetail,
  AgentFilters,
  AgentListItem,
  AgentVersion,
  AgentVersionInput,
  CreateAgentInput,
  UpdateAgentInput,
} from "./types"

/**
 * Plain functions, no React. Hooks wrap these; server components, tests and
 * one-off scripts can call them directly.
 */
export const agentsApi = {
  list: (t: string, filters: AgentFilters = {}): Promise<Paged<AgentListItem>> =>
    apiList<AgentListItem>(`${tenantPath(t)}/agents`, { query: filters }),

  get: (t: string, id: string): Promise<AgentDetail> =>
    api<AgentDetail>(`${tenantPath(t)}/agents/${id}`),

  versions: (t: string, id: string): Promise<AgentVersion[]> =>
    api<AgentVersion[]>(`${tenantPath(t)}/agents/${id}/versions`),

  create: (t: string, body: CreateAgentInput): Promise<{ id: string }> =>
    api<{ id: string }>(`${tenantPath(t)}/agents`, { method: "POST", body }),

  update: (t: string, id: string, body: UpdateAgentInput): Promise<AgentDetail> =>
    api<AgentDetail>(`${tenantPath(t)}/agents/${id}`, { method: "PATCH", body }),

  addVersion: (t: string, id: string, body: AgentVersionInput): Promise<{ version: number }> =>
    api<{ version: number }>(`${tenantPath(t)}/agents/${id}/versions`, { method: "POST", body }),

  publish: (t: string, id: string, version: number): Promise<AgentDetail> =>
    api<AgentDetail>(`${tenantPath(t)}/agents/${id}/publish`, { method: "POST", body: { version } }),

  /** pause | resume | archive — the server decides whether the transition is legal. */
  action: (t: string, id: string, action: AgentAction): Promise<AgentDetail> =>
    api<AgentDetail>(`${tenantPath(t)}/agents/${id}/${action}`, { method: "POST" }),
}
