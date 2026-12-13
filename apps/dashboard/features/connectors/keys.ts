import { tenantScope } from "@/features/shared/types"
import type { ConnectorFilters } from "./types"

export const connectorKeys = {
  all: (t: string) => [...tenantScope(t), "connectors"] as const,
  list: (t: string, filters?: ConnectorFilters) => [...connectorKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...connectorKeys.all(t), "detail", id] as const,
}
