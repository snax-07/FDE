"use client"

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useAgents } from "@/features/agents"
import { useConversation, useConversations, useCreateConversation, useDeleteConversation, useMessageStream, useSendMessage, useUpdateConversation } from "@/features/chat"
import { Button, Field, Modal, Select, StatusBadge, useDismiss } from "@/components/ui/primitives"
import { EmptyState, ErrorState, Loading, SkeletonTable, Spinner } from "@/components/ui/states"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { initials, timeAgo } from "@/lib/format"
import type { ChatMessage, ConversationDetail } from "@/features/chat"
export default function ChatPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  return (
    <Suspense fallback={<div className="page-wrap"><Loading /></div>}>
      <Chat tenantId={tenantId} />
    </Suspense>
  )
}

function Chat({ tenantId }: { tenantId: string }) {
  const search = useSearchParams()
  const toast = useToast()
  const { can, ready } = usePermissions(tenantId)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [newOpen, setNewOpen] = useState(false)

  const conversations = useConversations(tenantId, { archived: showArchived ? "true" : "false" })
  // Open the newest thread by default, without copying it into state: clearing
  // activeId (after a delete) then falls through to whatever is newest now.
  const openId = activeId ?? conversations.data?.data[0]?.id ?? null
  const conversation = useConversation(tenantId, openId)
  const createConversation = useCreateConversation(tenantId)
  const updateConversation = useUpdateConversation(tenantId)
  const deleteConversation = useDeleteConversation(tenantId)

  // Runnable agents only: the server refuses anything else, so offering it
  // would just produce an error the user cannot act on.
  const agents = useAgents(tenantId, { pageSize: 100, status: "ACTIVE" })
  const runnable = useMemo(() => (agents.data?.data ?? []).filter((a) => a.publishedVersion !== null), [agents.data])

  const preselected = search.get("agent")

  useEffect(() => {
    // Arriving from "Chat" on an agent page with no threads yet: open the
    // dialog once the list has confirmed it is empty. This is a one-shot
    // reaction to data arriving, not state that can be derived.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot dialog on first load
    if (preselected && !conversations.isPending && conversations.data?.data.length === 0) setNewOpen(true)
  }, [preselected, conversations.isPending, conversations.data])

  const canChat = ready && can("RUN_CREATE" as never)

  return (
    <div className="page-wrap">
      <PageHeader
        title="Chat"
        description="A thread with an agent. Each turn is a run, so it follows the same quotas, policies and audit trail as anything else."
        actions={
          <>
            <Button icon={showArchived ? "arrowLeft" : "archive"} onClick={() => { setShowArchived((v) => !v); setActiveId(null) }}>
              {showArchived ? "Active threads" : "Archived"}
            </Button>
            {canChat ? <Button variant="primary" icon="plus" onClick={() => setNewOpen(true)}>New conversation</Button> : null}
          </>
        }
      />

      <div className="chat-layout">
        <aside className="panel conversation-panel">
          <div className="conversation-heading">
            <div style={{ minWidth: 0 }}>
              <h2>{showArchived ? "Archived" : "Threads"}</h2>
              <p className="dim" style={{ fontSize: "var(--t-xs)", margin: "2px 0 0" }}>
                {conversations.data ? `${conversations.data.data.length} thread${conversations.data.data.length === 1 ? "" : "s"}` : "…"}
              </p>
            </div>
          </div>

          <div className="conversation-list">
            {conversations.isPending ? (
              <SkeletonTable rows={4} cols={1} />
            ) : conversations.isError ? (
              <ErrorState error={conversations.error} onRetry={() => void conversations.refetch()} />
            ) : conversations.data.data.length === 0 ? (
              <EmptyState
                icon="chat"
                title={showArchived ? "Nothing archived" : "No conversations yet"}
                description={showArchived ? "Archived threads are kept and can be restored." : "Start a thread with one of your published agents."}
              />
            ) : (
              conversations.data.data.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={c.id === openId ? "conversation-item active" : "conversation-item"}
                  onClick={() => setActiveId(c.id)}
                >
                  <span className="conversation-avatar" aria-hidden><Icon name="chat" size={15} /></span>
                  <span className="conversation-copy">
                    <strong>{c.title ?? "Untitled"}</strong>
                    <small>{c.agent?.name ?? "—"} · {timeAgo(c.updatedAt)}</small>
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="panel chat-panel">
          {!openId ? (
            <EmptyState
              icon="chat"
              title="No conversation open"
              description={runnable.length === 0 ? "Chat needs an agent that is active and has a published version." : "Pick a thread on the left, or start a new one."}
              action={
                runnable.length === 0 ? (
                  <Link href={`/t/${tenantId}/agents`} className="button">Go to agents</Link>
                ) : canChat ? (
                  <Button variant="primary" icon="plus" onClick={() => setNewOpen(true)}>New conversation</Button>
                ) : null
              }
            />
          ) : conversation.isPending ? (
            <Loading label="Opening conversation…" />
          ) : conversation.isError ? (
            <ErrorState error={conversation.error} onRetry={() => void conversation.refetch()} />
          ) : conversation.data ? (
            <Thread
              key={conversation.data.id}
              tenantId={tenantId}
              conversation={conversation.data}
              canChat={canChat}
              onArchive={async (archived) => {
                try {
                  await updateConversation.mutateAsync({ id: conversation.data!.id, archived })
                  toast.show(archived ? "Conversation archived." : "Conversation restored.")
                  setActiveId(null)
                } catch (err) {
                  toast.show(userMessage(err), "error")
                }
              }}
              onDelete={async () => {
                try {
                  await deleteConversation.mutateAsync(conversation.data!.id)
                  toast.show("Conversation deleted.")
                  setActiveId(null)
                } catch (err) {
                  toast.show(userMessage(err), "error")
                }
              }}
            />
          ) : null}
        </section>
      </div>

      <NewConversationModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        agents={runnable}
        loading={agents.isPending}
        defaultAgentId={preselected}
        busy={createConversation.isPending}
        tenantId={tenantId}
        onCreate={async (agentId, message) => {
          try {
            const result = await createConversation.mutateAsync({ agentId, message: message || undefined })
            setActiveId(result.conversation.id)
            setNewOpen(false)
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />
    </div>
  )
}

function Thread({
  tenantId, conversation, canChat, onArchive, onDelete,
}: {
  tenantId: string
  conversation: ConversationDetail
  canChat: boolean
  onArchive: (archived: boolean) => void
  onDelete: () => void
}) {
  const toast = useToast()
  const send = useSendMessage(tenantId, conversation.id)
  const [draft, setDraft] = useState("")
  const [menuOpen, setMenuOpen] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const menuRef = useDismiss<HTMLDivElement>(menuOpen, useCallback(() => setMenuOpen(false), []))

  // Poll only while a reply is in flight; an idle thread makes no requests.
  const pendingFromServer = Boolean(conversation.activeRun)
  const stream = useMessageStream(tenantId, conversation.id, pendingFromServer || send.isPending)
  const waiting = stream.data?.pending ?? pendingFromServer

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [conversation.messages.length, waiting])

  const archived = Boolean(conversation.archivedAt)
  const agentUnavailable = conversation.agent?.status && conversation.agent.status !== "ACTIVE"
  const blocked = archived || !canChat || Boolean(agentUnavailable)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const content = draft.trim()
    if (!content || waiting) return
    setDraft("")
    try {
      await send.mutateAsync(content)
    } catch (err) {
      // The optimistic bubble is rolled back by the mutation; put the words back
      // in the composer so nothing the user typed is lost.
      setDraft(content)
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <>
      <header className="chat-head">
        <span className="agent-avatar" aria-hidden><Icon name="agent" size={16} /></span>
        <div className="chat-head-copy">
          <strong className="truncate">{conversation.title ?? "Untitled"}</strong>
          <small>
            {conversation.agent?.name ?? "—"}
            {conversation.agent?.status ? <StatusBadge status={conversation.agent.status} /> : null}
          </small>
        </div>
        <div className="row" style={{ gap: 4, position: "relative" }} ref={menuRef}>
          {conversation.agent?.id ? (
            <Link href={`/t/${tenantId}/agents/${conversation.agent.id}`} className="button compact">
              <Icon name="agent" size={14} />Agent
            </Link>
          ) : null}
          <button
            type="button"
            className="icon-button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Conversation options"
          >
            <Icon name="more" size={17} />
          </button>
          {menuOpen ? (
            <div className="menu menu-down" role="menu">
              <button type="button" className="menu-item" role="menuitem" onClick={() => { setMenuOpen(false); onArchive(!archived) }}>
                <span className="icon"><Icon name="archive" size={15} /></span>
                {archived ? "Restore" : "Archive"}
              </button>
              <div className="menu-sep" />
              <button type="button" className="menu-item danger" role="menuitem" onClick={() => { setMenuOpen(false); onDelete() }}>
                <span className="icon"><Icon name="trash" size={15} /></span>
                Delete
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="chat-messages">
        {conversation.messages.length === 0 ? (
          <div className="chat-empty">
            <span className="chat-empty-mark" aria-hidden><Icon name="sparkle" size={24} /></span>
            <h2>Say something to start</h2>
            <p>Every message you send runs {conversation.agent?.name ?? "the agent"} once, and you can open the run to see exactly what happened.</p>
          </div>
        ) : (
          conversation.messages.map((m) => <Bubble key={m.id} message={m} tenantId={tenantId} />)
        )}

        {waiting ? (
          <div className="chat-message">
            <span className="message-avatar" aria-hidden>AI</span>
            <div>
              <p className="dim" style={{ display: "flex", alignItems: "center", gap: 9 }}><Spinner /> thinking…</p>
            </div>
          </div>
        ) : null}
        <div ref={bottom} />
      </div>

      <form className="chat-composer" onSubmit={submit}>
        {blocked ? (
          <p className="dim" style={{ padding: "4px 0" }}>
            {archived
              ? "This conversation is archived. Restore it to continue."
              : agentUnavailable
                ? `${conversation.agent?.name} is ${conversation.agent?.status?.toLowerCase()}. Activate it to continue this thread.`
                : "Your role cannot start agent runs, so you cannot send messages."}
          </p>
        ) : (
          <>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter makes a new line.
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  void submit(e)
                }
              }}
              rows={3}
              placeholder={waiting ? "Waiting for the agent to reply…" : "Message the agent…"}
              disabled={waiting}
              aria-label="Message"
            />
            <div className="chat-composer-foot">
              <small>{waiting ? "One reply at a time." : "Enter to send · Shift+Enter for a new line"}</small>
              <Button type="submit" variant="primary" size="compact" icon="send" loading={send.isPending} disabled={!draft.trim() || waiting}>
                Send
              </Button>
            </div>
          </>
        )}
      </form>
    </>
  )
}

function Bubble({ message, tenantId }: { message: ChatMessage; tenantId: string }) {
  const isUser = message.role === "USER"
  const isSystem = message.role === "SYSTEM"
  const runId = message.metadata?.runId

  if (isSystem) {
    return (
      <div className="notice warn" style={{ alignSelf: "center", maxWidth: 560 }}>
        <span className="icon"><Icon name="alert" size={16} /></span>
        <div>
          {message.content}
          {runId ? <> · <Link href={`/t/${tenantId}/runs/${runId}`} className="text-button">view run</Link></> : null}
        </div>
      </div>
    )
  }

  return (
    <div className={isUser ? "chat-message user-message" : "chat-message"}>
      <span className="message-avatar" aria-hidden>{isUser ? initials("You") : "AI"}</span>
      <div>
        <p>{message.content}</p>
        <small>
          {timeAgo(message.createdAt)}
          {runId && !isUser ? <> · <Link href={`/t/${tenantId}/runs/${runId}`}>run</Link></> : null}
        </small>
      </div>
    </div>
  )
}

type NewConversationProps = {
  open: boolean
  onClose: () => void
  agents: Array<{ id: string; name: string }>
  loading: boolean
  defaultAgentId: string | null
  busy: boolean
  tenantId: string
  onCreate: (agentId: string, message: string) => void
}

/** Mounted only while open, so the agent preset is just initial state. */
function NewConversationModal(props: NewConversationProps) {
  if (!props.open) return null
  return <NewConversationBody {...props} />
}

function NewConversationBody({
  open, onClose, agents, loading, defaultAgentId, onCreate, busy, tenantId,
}: NewConversationProps) {
  const [agentId, setAgentId] = useState(
    () => (defaultAgentId && agents.some((a) => a.id === defaultAgentId) ? defaultAgentId : agents[0]?.id ?? ""),
  )
  const [message, setMessage] = useState("")

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New conversation"
      description="Each message runs the agent, so chat follows the same quotas and limits as any other run."
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="chat" loading={busy} disabled={!agentId} onClick={() => onCreate(agentId, message)}>Start</Button>
        </>
      }
    >
      {loading ? (
        <Loading label="Loading agents…" />
      ) : agents.length === 0 ? (
        <EmptyState
          icon="agent"
          title="No agent is ready"
          description="Chat needs an agent that is active and has a published version."
          action={<Link href={`/t/${tenantId}/agents`} className="button">Go to agents</Link>}
        />
      ) : (
        <div className="stack">
          <Field label="Agent" required>
            <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} chevron={false}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
          <Field label="First message" hint="Optional — you can start empty and type in the thread.">
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} />
          </Field>
        </div>
      )}
    </Modal>
  )
}
