import { api, apiList, request } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { Run } from "@/features/runs/types"
import type { ChatMessage, Conversation, ConversationDetail, ConversationFilters, MessagePage } from "./types"

export const chatApi = {
  list: (t: string, filters: ConversationFilters = {}): Promise<Paged<Conversation>> =>
    apiList<Conversation>(`${tenantPath(t)}/conversations`, { query: filters }),

  get: (t: string, id: string): Promise<ConversationDetail> =>
    api<ConversationDetail>(`${tenantPath(t)}/conversations/${id}`),

  /**
   * Messages after `after`, plus a meta block saying whether a reply is still
   * being generated. The cursor is what keeps a reply that lands between two
   * polls from being missed or shown twice.
   */
  messagesAfter: async (
    t: string,
    id: string,
    after?: string,
    limit = 200,
  ): Promise<{ messages: ChatMessage[]; page: MessagePage }> => {
    const res = await request<ChatMessage[]>(`${tenantPath(t)}/conversations/${id}/messages`, {
      query: { after, limit },
    })
    const meta = (res.meta ?? {}) as unknown as MessagePage
    return {
      messages: res.data ?? [],
      page: { pending: Boolean(meta.pending), activeRun: meta.activeRun ?? null, lastMessageId: meta.lastMessageId ?? null },
    }
  },

  create: (t: string, body: { agentId: string; title?: string; message?: string }) =>
    api<{ conversation: Conversation; message: ChatMessage | null; run: Run | null }>(
      `${tenantPath(t)}/conversations`,
      { method: "POST", body },
    ),

  /** Rejected with REPLY_IN_FLIGHT if the agent is still answering. */
  send: (t: string, id: string, content: string) =>
    api<{ message: ChatMessage; run: Run }>(`${tenantPath(t)}/conversations/${id}/messages`, {
      method: "POST",
      body: { content },
    }),

  update: (t: string, id: string, body: { title?: string; archived?: boolean }): Promise<Conversation> =>
    api<Conversation>(`${tenantPath(t)}/conversations/${id}`, { method: "PATCH", body }),

  remove: (t: string, id: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/conversations/${id}`, { method: "DELETE" }),
}
