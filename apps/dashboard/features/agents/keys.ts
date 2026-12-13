import { tenantScope } from "@/features/shared/types"
import type { AgentFilters } from "./types"

/**
 * Keys are nested so a broad invalidate works: dropping `all(t)` also drops
 * every list, detail and version query underneath it.
 */
export const agentKeys = {
  all: (t: string) => [...tenantScope(t), "agents"] as const,
  list: (t: string, filters?: AgentFilters) => [...agentKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...agentKeys.all(t), "detail", id] as const,
  versions: (t: string, id: string) => [...agentKeys.all(t), "detail", id, "versions"] as const,
}
