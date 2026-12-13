"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { chatApi } from "./api"
import { chatKeys } from "./keys"
import { isOptimistic, OPTIMISTIC_PREFIX, type ChatMessage, type ConversationDetail, type ConversationFilters } from "./types"

export function useConversations(t: string, filters: ConversationFilters = {}) {
  return useQuery({ queryKey: chatKeys.list(t, filters), queryFn: () => chatApi.list(t, filters) })
}

export function useConversation(t: string, id: string | null) {
  return useQuery({
    queryKey: chatKeys.detail(t, id ?? "none"),
    queryFn: () => chatApi.get(t, id as string),
    enabled: Boolean(id),
  })
}

/**
 * Incremental poll for an open thread. It only runs while a reply is in
 * flight, so an idle thread costs nothing.
 */
export function useMessageStream(t: string, conversationId: string | null, enabled: boolean) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: chatKeys.stream(t, conversationId ?? "none"),
    enabled: Boolean(conversationId) && enabled,
    refetchInterval: (q) => {
      const last = q.state.data as { pending: boolean } | undefined
      return last?.pending === false ? false : 1_500
    },
    queryFn: async () => {
      const id = conversationId as string
      const key = chatKeys.detail(t, id)
      const cached = qc.getQueryData<ConversationDetail>(key)
      const { messages, page } = await chatApi.messagesAfter(t, id, cached?.messages.at(-1)?.id)

      if (messages.length && cached) {
        const seen = new Set(cached.messages.map((m) => m.id))
        qc.setQueryData<ConversationDetail>(key, {
          ...cached,
          messages: [...cached.messages, ...messages.filter((m) => !seen.has(m.id))],
          activeRun: page.activeRun,
        })
      } else if (cached && cached.activeRun?.id !== page.activeRun?.id) {
        qc.setQueryData<ConversationDetail>(key, { ...cached, activeRun: page.activeRun })
      }

      // A finished reply changes the thread's position in the sidebar.
      if (!page.pending) void qc.invalidateQueries({ queryKey: chatKeys.all(t) })
      return page
    },
  })
}

export function useCreateConversation(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { agentId: string; title?: string; message?: string }) => chatApi.create(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatKeys.all(t) }),
  })
}

export function useSendMessage(t: string, conversationId: string) {
  const qc = useQueryClient()
  const key = chatKeys.detail(t, conversationId)
  return useMutation({
    mutationFn: (content: string) => chatApi.send(t, conversationId, content),
    // Show the user's own words immediately; the rollback puts them back in the
    // composer if the send fails.
    onMutate: async (content) => {
      await qc.cancelQueries({ queryKey: key })
      const previous = qc.getQueryData<ConversationDetail>(key)
      if (previous) {
        const optimistic: ChatMessage = {
          id: `${OPTIMISTIC_PREFIX}${Date.now()}`,
          role: "USER",
          content,
          metadata: null,
          createdAt: new Date().toISOString(),
        }
        qc.setQueryData<ConversationDetail>(key, { ...previous, messages: [...previous.messages, optimistic] })
      }
      return { previous }
    },
    onError: (_err, _content, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous)
    },
    onSuccess: (result) => {
      const current = qc.getQueryData<ConversationDetail>(key)
      if (!current) return
      // Swap the optimistic bubble for the stored one so its id is real.
      qc.setQueryData<ConversationDetail>(key, {
        ...current,
        messages: [...current.messages.filter((m) => !isOptimistic(m)), result.message],
        activeRun: result.run,
      })
    },
  })
}

export function useUpdateConversation(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; title?: string; archived?: boolean }) =>
      chatApi.update(t, id, body),
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: chatKeys.all(t) })
      void qc.invalidateQueries({ queryKey: chatKeys.detail(t, vars.id) })
    },
  })
}

export function useDeleteConversation(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => chatApi.remove(t, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatKeys.all(t) }),
  })
}
