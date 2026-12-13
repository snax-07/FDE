import { tenantScope } from "@/features/shared/types"

export const providerKeys = {
  all: (t: string) => [...tenantScope(t), "providers"] as const,
  list: (t: string) => [...providerKeys.all(t), "list"] as const,
  secrets: (t: string) => [...tenantScope(t), "secrets"] as const,
}
