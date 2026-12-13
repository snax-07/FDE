import { tenantScope } from "@/features/shared/types"

export const tenantKeys = {
  list: () => ["tenants"] as const,
  detail: (t: string) => [...tenantScope(t), "detail"] as const,
  overview: (t: string) => [...tenantScope(t), "overview"] as const,
  health: (t: string) => [...tenantScope(t), "health"] as const,
  settings: (t: string) => [...tenantScope(t), "settings"] as const,
  roles: (t: string) => [...tenantScope(t), "roles"] as const,
}
