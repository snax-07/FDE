import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { Job, JobAction, JobFilters } from "./types"

export const jobsApi = {
  list: (t: string, filters: JobFilters = {}): Promise<Paged<Job>> =>
    apiList<Job>(`${tenantPath(t)}/jobs`, { query: filters }),

  act: (t: string, id: string, action: JobAction): Promise<Job> =>
    api<Job>(`${tenantPath(t)}/jobs/${id}/${action}`, { method: "POST" }),
}
