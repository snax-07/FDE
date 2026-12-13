import { z } from 'zod'
import { Prisma, type Conversation, type Message } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { conflict, forbidden, notFound, unprocessable } from '../../domain/errors'
import { actorUserId, assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { pageArgs, pageMeta, type Pagination } from '../../http/validation'
import { createRun, serializeRun, TERMINAL } from '../runs/runs.service'
import { getSetting } from '../tenants/tenants.service'

/**
 * Chat on top of agent runs.
 *
 * A conversation is a durable thread owned by one user inside one tenant. Each
 * user turn is persisted as a Message, then executed as a normal AgentRun bound
 * to the conversation — so chat inherits the whole run pipeline: quotas,
 * idempotency, cancellation, provider circuit breaking, logs and audit. The
 * assistant turn is written by runs.service when that run reaches a terminal
 * state, which keeps exactly one writer per message and makes a replayed or
 * retried run safe.
 */

/** Turns replayed to the model as context. Older turns are dropped, not summarised. */
export const HISTORY_TURNS = 20
const TITLE_FROM_PROMPT = 60

export const createConversationSchema = z.object({
  agentId: z.string().uuid(),
  title: z.string().trim().min(1).max(120).optional(),
  /** Optional first turn, so "new chat with a message" is one request. */
  message: z.string().trim().min(1).max(200_000).optional(),
})

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  archived: z.boolean().optional(),
})

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(200_000),
  /** Retries with the same key return the original turn instead of running the agent twice. */
  idempotencyKey: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/).optional(),
})

export const listConversationsQuery = z.object({
  agentId: z.string().uuid().optional(),
  archived: z.enum(['true', 'false']).default('false'),
  /** Admins with CONVERSATION_READ_ALL may widen the scope to the whole tenant. */
  scope: z.enum(['mine', 'tenant']).default('mine'),
})

function serializeMessage(m: Message) {
  return { id: m.id, role: m.role, content: m.content, metadata: m.metadata, createdAt: m.createdAt }
}

function serializeConversation(c: Conversation & { agent?: { id: string; name: string; status: string } | null; _count?: { messages: number } }) {
  return {
    id: c.id, title: c.title, agent: c.agent ?? (c.agentId ? { id: c.agentId } : null), userId: c.userId,
    messageCount: c._count?.messages, archivedAt: c.archivedAt, createdAt: c.createdAt, updatedAt: c.updatedAt,
  }
}

/**
 * Loads a conversation the caller is allowed to see. Threads are personal:
 * another member's conversation is invisible without CONVERSATION_READ_ALL,
 * and invisible means 404 rather than 403 so ids cannot be probed.
 */
async function loadConversation(ctx: TenantContext, id: string, forWriting: boolean) {
  const c = await prisma.conversation.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!c) throw notFound('Conversation')
  const userId = actorUserId(ctx)
  if (c.userId === userId) return c
  if (forWriting) throw notFound('Conversation') // never write into someone else's thread
  if (!ctx.permissions.has('CONVERSATION_READ_ALL')) throw notFound('Conversation')
  return c
}

async function runnableAgent(ctx: TenantContext, agentId: string) {
  const agent = await prisma.agent.findFirst({ where: { id: agentId, tenantId: ctx.tenantId }, select: { id: true, name: true, status: true, publishedVersion: true } })
  if (!agent) throw notFound('Agent')
  if (agent.status !== 'ACTIVE' || !agent.publishedVersion) {
    throw unprocessable(`Agent is ${agent.status.toLowerCase()}; only active, published agents can be chatted with`, 'AGENT_NOT_RUNNABLE')
  }
  return agent
}

// ------------------------------------------------------------------- reads

export async function listConversations(ctx: TenantContext, p: Pagination, f: z.infer<typeof listConversationsQuery>) {
  const userId = actorUserId(ctx)
  if (!userId) throw forbidden('Conversations belong to a user')
  const tenantWide = f.scope === 'tenant' && ctx.permissions.has('CONVERSATION_READ_ALL')
  const where: Prisma.ConversationWhereInput = {
    tenantId: ctx.tenantId,
    ...(tenantWide ? {} : { userId }),
    ...(f.agentId ? { agentId: f.agentId } : {}),
    ...(f.archived === 'true' ? { archivedAt: { not: null } } : { archivedAt: null }),
    ...(p.q ? { title: { contains: p.q, mode: 'insensitive' } } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.conversation.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      ...pageArgs(p),
      include: { agent: { select: { id: true, name: true, status: true } }, _count: { select: { messages: true } } },
    }),
    prisma.conversation.count({ where }),
  ])
  return { data: rows.map(serializeConversation), meta: { ...pageMeta(p, total), scope: tenantWide ? 'tenant' : 'mine' } }
}

export async function getConversation(ctx: TenantContext, id: string, limit = 200) {
  const c = await loadConversation(ctx, id, false)
  const [agent, messages, activeRun] = await Promise.all([
    c.agentId ? prisma.agent.findFirst({ where: { id: c.agentId, tenantId: ctx.tenantId }, select: { id: true, name: true, status: true } }) : null,
    prisma.message.findMany({ where: { conversationId: c.id, tenantId: ctx.tenantId }, orderBy: { createdAt: 'asc' }, take: limit }),
    prisma.agentRun.findFirst({ where: { conversationId: c.id, status: { notIn: TERMINAL } }, orderBy: { createdAt: 'desc' } }),
  ])
  return {
    ...serializeConversation({ ...c, agent }),
    messages: messages.map(serializeMessage),
    activeRun: activeRun ? serializeRun(activeRun) : null,
  }
}

/**
 * Incremental fetch for an open thread. `after` is the id of the newest message
 * the client already has, so a reply that lands between polls is never missed
 * and never duplicated.
 */
export async function getMessages(ctx: TenantContext, id: string, after: string | undefined, limit: number) {
  const c = await loadConversation(ctx, id, false)
  let cursor: { createdAt: Date; id: string } | null = null
  if (after) {
    const anchor = await prisma.message.findFirst({ where: { id: after, conversationId: c.id }, select: { createdAt: true, id: true } })
    if (!anchor) throw unprocessable('Unknown message cursor', 'BAD_CURSOR')
    cursor = anchor
  }
  const messages = await prisma.message.findMany({
    where: {
      conversationId: c.id,
      tenantId: ctx.tenantId,
      ...(cursor ? { OR: [{ createdAt: { gt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { gt: cursor.id } }] } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
  const activeRun = await prisma.agentRun.findFirst({ where: { conversationId: c.id, status: { notIn: TERMINAL } }, orderBy: { createdAt: 'desc' } })
  return {
    data: messages.map(serializeMessage),
    meta: {
      lastMessageId: messages.at(-1)?.id ?? after ?? null,
      // The client keeps polling while this is set; it is how it knows a reply
      // is still coming rather than the thread simply being quiet.
      pending: Boolean(activeRun),
      activeRun: activeRun ? serializeRun(activeRun) : null,
    },
  }
}

// ------------------------------------------------------------------ writes

export async function createConversation(ctx: TenantContext, input: z.infer<typeof createConversationSchema>) {
  assertPermission(ctx, 'AGENT_READ')
  const userId = actorUserId(ctx)
  if (!userId) throw forbidden('Conversations belong to a user')
  const agent = await runnableAgent(ctx, input.agentId)
  const open = await prisma.conversation.count({ where: { tenantId: ctx.tenantId, userId, archivedAt: null } })
  if (open >= 500) throw unprocessable('Too many open conversations; archive some first', 'CONVERSATION_QUOTA')

  const conversation = await prisma.$transaction(async (tx) => {
    const c = await tx.conversation.create({
      data: { tenantId: ctx.tenantId, userId, agentId: agent.id, title: input.title ?? (input.message ? titleFrom(input.message) : `Chat with ${agent.name}`) },
    })
    await audit(fromCtx(ctx, 'conversation.created', { entityType: 'Conversation', entityId: c.id, metadata: { agentId: agent.id } }), tx)
    return c
  })
  if (!input.message) return { conversation: serializeConversation({ ...conversation, agent }), message: null, run: null }
  const sent = await sendMessage(ctx, conversation.id, { content: input.message })
  return { conversation: serializeConversation({ ...conversation, agent }), ...sent }
}

function titleFrom(text: string): string {
  const firstLine = text.trim().split('\n')[0] ?? ''
  return firstLine.length > TITLE_FROM_PROMPT ? `${firstLine.slice(0, TITLE_FROM_PROMPT)}…` : firstLine || 'New chat'
}

/**
 * One chat turn: persist what the user said, then run the agent on it.
 *
 * The user message is written first and on its own, so a turn is never lost
 * because the run could not start (quota, paused agent, provider down) — the
 * thread shows what was asked and why it did not answer.
 */
export async function sendMessage(ctx: TenantContext, conversationId: string, input: z.infer<typeof sendMessageSchema>) {
  assertPermission(ctx, 'RUN_CREATE')
  const c = await loadConversation(ctx, conversationId, true)
  if (c.archivedAt) throw conflict('This conversation is archived', 'CONVERSATION_ARCHIVED')
  if (!c.agentId) throw unprocessable('This conversation has no agent', 'AGENT_REQUIRED')
  await runnableAgent(ctx, c.agentId)

  // One answer at a time: a second turn sent while the agent is still replying
  // would run against history that does not yet contain the pending answer.
  const pending = await prisma.agentRun.findFirst({ where: { conversationId: c.id, status: { notIn: TERMINAL } }, select: { id: true } })
  if (pending) throw conflict('The agent is still replying in this conversation', 'REPLY_IN_FLIGHT')

  const maxChars = await getSetting(ctx.tenantId, 'runs.maxInputChars')
  if (input.content.length > maxChars) throw unprocessable(`Message exceeds ${maxChars} characters`, 'INPUT_TOO_LARGE')

  const history = await recentTurns(c.id, ctx.tenantId)
  const userMessage = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { tenantId: ctx.tenantId, conversationId: c.id, role: 'USER', content: input.content } })
    await tx.conversation.update({ where: { id: c.id }, data: { updatedAt: new Date(), ...(c.title ? {} : { title: titleFrom(input.content) }) } })
    return m
  })

  try {
    const { run } = await createRun(
      ctx,
      c.agentId,
      { input: { prompt: input.content, history }, idempotencyKey: input.idempotencyKey ?? `chat:${userMessage.id}` },
      { conversationId: c.id },
    )
    return { message: serializeMessage(userMessage), run: serializeRun(run) }
  } catch (err) {
    // Leave the question in the thread and record why nothing answered it.
    await prisma.message.create({
      data: {
        tenantId: ctx.tenantId, conversationId: c.id, role: 'SYSTEM',
        content: `The agent could not be started: ${(err as Error).message}`,
        metadata: { kind: 'run_rejected', code: (err as { code?: string }).code ?? null },
      },
    })
    throw err
  }
}

/** Prior turns replayed to the model, oldest first. SYSTEM notes are local to the UI. */
async function recentTurns(conversationId: string, tenantId: string) {
  const rows = await prisma.message.findMany({
    where: { conversationId, tenantId, role: { in: ['USER', 'ASSISTANT'] } },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_TURNS,
    select: { role: true, content: true },
  })
  return rows.reverse().map((m) => ({ role: m.role === 'USER' ? ('user' as const) : ('assistant' as const), content: m.content }))
}

export async function updateConversation(ctx: TenantContext, id: string, input: z.infer<typeof updateConversationSchema>) {
  const c = await loadConversation(ctx, id, true)
  const u = await prisma.conversation.update({
    where: { id: c.id },
    data: { title: input.title, ...(input.archived === undefined ? {} : { archivedAt: input.archived ? new Date() : null }) },
  })
  return serializeConversation(u)
}

export async function deleteConversation(ctx: TenantContext, id: string) {
  const c = await prisma.conversation.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!c) throw notFound('Conversation')
  const own = c.userId === actorUserId(ctx)
  if (!own) assertPermission(ctx, 'CONVERSATION_DELETE')
  const active = await prisma.agentRun.count({ where: { conversationId: c.id, status: { notIn: TERMINAL } } })
  if (active) throw conflict('Wait for the agent to finish replying, or cancel the run first', 'REPLY_IN_FLIGHT')
  await prisma.$transaction(async (tx) => {
    // Runs are evidence and are kept; they simply stop pointing at a thread.
    await tx.agentRun.updateMany({ where: { conversationId: c.id }, data: { conversationId: null } })
    await tx.conversation.delete({ where: { id: c.id } })
    await audit(fromCtx(ctx, 'conversation.deleted', { entityType: 'Conversation', entityId: c.id, metadata: { ownThread: own } }), tx)
  })
}
