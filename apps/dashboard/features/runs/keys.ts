import { tenantScope } from "@/features/shared/types"
import type { RunFilters } from "./types"

export const runKeys = {
  all: (t: string) => [...tenantScope(t), "runs"] as const,
  list: (t: string, filters?: RunFilters) => [...runKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...runKeys.all(t), "detail", id] as const,
  logs: (t: string, id: string) => [...runKeys.all(t), "detail", id, "logs"] as const,
}
