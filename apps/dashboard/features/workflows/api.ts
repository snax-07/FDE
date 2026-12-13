import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { Execution } from "@/features/executions/types"
import type { Workflow, WorkflowAction, WorkflowDetail, WorkflowFilters, WorkflowInput } from "./types"

export const workflowsApi = {
  list: (t: string, filters: WorkflowFilters = {}): Promise<Paged<Workflow>> =>
    apiList<Workflow>(`${tenantPath(t)}/workflows`, { query: filters }),

  get: (t: string, id: string): Promise<WorkflowDetail> =>
    api<WorkflowDetail>(`${tenantPath(t)}/workflows/${id}`),

  create: (t: string, body: WorkflowInput): Promise<Workflow> =>
    api<Workflow>(`${tenantPath(t)}/workflows`, { method: "POST", body }),

  update: (t: string, id: string, body: WorkflowInput): Promise<Workflow> =>
    api<Workflow>(`${tenantPath(t)}/workflows/${id}`, { method: "PATCH", body }),

  setStatus: (t: string, id: string, action: WorkflowAction): Promise<Workflow> =>
    api<Workflow>(`${tenantPath(t)}/workflows/${id}/${action}`, { method: "POST" }),

  /** Starts a run of the whole workflow; the worker advances it step by step. */
  execute: (t: string, id: string, body: { input: { prompt: string }; idempotencyKey?: string }): Promise<Execution> =>
    api<Execution>(`${tenantPath(t)}/workflows/${id}/executions`, { method: "POST", body }),
}
