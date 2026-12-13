import { tenantScope } from "@/features/shared/types"

export const apiKeyKeys = {
  all: (t: string) => [...tenantScope(t), "api-keys"] as const,
  list: (t: string) => [...apiKeyKeys.all(t), "list"] as const,
}
