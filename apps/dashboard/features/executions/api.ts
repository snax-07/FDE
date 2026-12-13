import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { Execution, ExecutionDetail, ExecutionFilters } from "./types"

export const executionsApi = {
  list: (t: string, filters: ExecutionFilters = {}): Promise<Paged<Execution>> =>
    apiList<Execution>(`${tenantPath(t)}/workflow-executions`, { query: filters }),

  get: (t: string, id: string): Promise<ExecutionDetail> =>
    api<ExecutionDetail>(`${tenantPath(t)}/workflow-executions/${id}`),

  cancel: (t: string, id: string): Promise<ExecutionDetail> =>
    api<ExecutionDetail>(`${tenantPath(t)}/workflow-executions/${id}/cancel`, { method: "POST" }),
}
