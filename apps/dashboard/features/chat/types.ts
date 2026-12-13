import type { AgentStatus } from "@/features/agents/types"
import type { Run } from "@/features/runs/types"

export type Conversation = {
  id: string
  title: string | null
  agent: { id: string; name?: string; status?: AgentStatus } | null
  userId: string
  messageCount?: number
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ChatMessage = {
  id: string
  role: "USER" | "ASSISTANT" | "SYSTEM" | "TOOL"
  content: string
  metadata: { runId?: string; status?: string; errorCode?: string | null; kind?: string } | null
  createdAt: string
}

export type ConversationDetail = Conversation & { messages: ChatMessage[]; activeRun: Run | null }

export type ConversationFilters = {
  agentId?: string
  archived?: "true" | "false"
  scope?: "mine" | "tenant"
  q?: string
}

/** The meta block the message endpoint returns alongside new messages. */
export type MessagePage = { pending: boolean; activeRun: Run | null; lastMessageId: string | null }

export const OPTIMISTIC_PREFIX = "optimistic-"
export const isOptimistic = (m: Pick<ChatMessage, "id">) => m.id.startsWith(OPTIMISTIC_PREFIX)
