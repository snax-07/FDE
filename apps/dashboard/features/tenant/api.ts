import { api } from "@/lib/api/client"
import { tenantPath } from "@/features/shared/types"
import type {
  CreateTenantInput,
  SystemHealth,
  Tenant,
  TenantLifecycleInput,
  TenantListItem,
  TenantOverview,
  TenantSettings,
  UpdateTenantInput,
} from "./types"

export const tenantApi = {
  list: (): Promise<TenantListItem[]> => api<TenantListItem[]>("/tenants"),

  create: (body: CreateTenantInput): Promise<Tenant> =>
    api<Tenant>("/tenants", { method: "POST", body }),

  get: (t: string): Promise<Tenant> => api<Tenant>(tenantPath(t)),

  update: (t: string, body: UpdateTenantInput): Promise<Tenant> =>
    api<Tenant>(tenantPath(t), { method: "PATCH", body }),

  overview: (t: string): Promise<TenantOverview> => api<TenantOverview>(`${tenantPath(t)}/overview`),

  health: (t: string): Promise<SystemHealth> => api<SystemHealth>(`${tenantPath(t)}/system/health`),

  settings: (t: string): Promise<TenantSettings> => api<TenantSettings>(`${tenantPath(t)}/settings`),

  updateSettings: (t: string, body: Record<string, number | null>): Promise<TenantSettings> =>
    api<TenantSettings>(`${tenantPath(t)}/settings`, { method: "PUT", body }),

  lifecycle: (t: string, { action, confirmSlug }: TenantLifecycleInput): Promise<Tenant> =>
    api<Tenant>(`${tenantPath(t)}/${action}`, {
      method: "POST",
      body: action === "archive" ? { confirmSlug } : undefined,
    }),
}
