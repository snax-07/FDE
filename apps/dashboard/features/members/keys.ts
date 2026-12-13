import { tenantScope } from "@/features/shared/types"
import type { MemberFilters } from "./types"

export const memberKeys = {
  all: (t: string) => [...tenantScope(t), "members"] as const,
  list: (t: string, filters?: MemberFilters) => [...memberKeys.all(t), "list", filters ?? null] as const,
  invitations: (t: string) => [...tenantScope(t), "invitations"] as const,
  roles: (t: string) => [...tenantScope(t), "roles"] as const,
}
