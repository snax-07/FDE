import { api, apiList } from "@/lib/api/client"
import type { Paged } from "@/features/shared/types"
import type { Notification } from "./types"

export const notificationsApi = {
  list: (unreadOnly = false): Promise<Paged<Notification>> =>
    apiList<Notification>("/notifications", { query: { unread: unreadOnly ? "true" : undefined } }),

  /** Pass "all" to clear the whole list in one call. */
  markRead: (id: string | "all"): Promise<void> =>
    id === "all"
      ? api<void>("/notifications/read-all", { method: "POST" })
      : api<void>(`/notifications/${id}/read`, { method: "POST" }),
}
