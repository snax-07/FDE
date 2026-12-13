import { api, apiList, request } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { CreateRunInput, Run, RunDetail, RunFilters, RunLog, RunLogPage } from "./types"

export const runsApi = {
  list: (t: string, filters: RunFilters = {}): Promise<Paged<Run>> =>
    apiList<Run>(`${tenantPath(t)}/runs`, { query: filters }),

  get: (t: string, id: string): Promise<RunDetail> =>
    api<RunDetail>(`${tenantPath(t)}/runs/${id}`),

  /**
   * Log lines after `afterSeq`, plus the meta block the endpoint returns. The
   * cursor is what keeps the tail exact — no gaps and no repeats.
   */
  logsAfter: async (
    t: string,
    id: string,
    afterSeq = 0,
    limit = 200,
  ): Promise<{ logs: RunLog[]; page: RunLogPage }> => {
    const res = await request<RunLog[]>(`${tenantPath(t)}/runs/${id}/logs`, { query: { afterSeq, limit } })
    return { logs: res.data ?? [], page: (res.meta ?? {}) as unknown as RunLogPage }
  },

  create: (t: string, agentId: string, body: CreateRunInput): Promise<Run> =>
    api<Run>(`${tenantPath(t)}/agents/${agentId}/runs`, { method: "POST", body }),

  /** Asks for cancellation. For an edge run this only lands on the next lease renewal. */
  cancel: (t: string, id: string): Promise<RunDetail> =>
    api<RunDetail>(`${tenantPath(t)}/runs/${id}/cancel`, { method: "POST" }),
}
