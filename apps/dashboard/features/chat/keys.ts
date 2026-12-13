import { tenantScope } from "@/features/shared/types"
import type { ConversationFilters } from "./types"

export const chatKeys = {
  all: (t: string) => [...tenantScope(t), "conversations"] as const,
  list: (t: string, filters?: ConversationFilters) => [...chatKeys.all(t), "list", filters ?? null] as const,
  detail: (t: string, id: string) => [...chatKeys.all(t), "detail", id] as const,
  stream: (t: string, id: string) => [...chatKeys.all(t), "detail", id, "stream"] as const,
}
