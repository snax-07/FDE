import { z } from 'zod'
import { Prisma, type AgentRun, type LogLevel } from '@prisma/client'
import ENV from '../../config/env'
import { prisma, type DbOrTx } from '../../infrastructure/database/client'
import { conflict, notFound, tooManyRequests, unprocessable } from '../../domain/errors'
import { actorUserId, assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { enqueue } from '../../infrastructure/queue/job-queue'
import { pageArgs, pageMeta, sortBy, type Pagination } from '../../http/validation'
import { metrics } from '../../infrastructure/observability/metrics'
import { publish } from '../../events/publishers'
import { getSetting } from '../tenants/tenants.service'
import { policyOf } from '../agents/agents.service'

export const TERMINAL: AgentRun['status'][] = ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'CANCELLED']
export const ACTIVE: AgentRun['status'][] = ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL']

export const runInputSchema = z.object({
  prompt: z.string().min(1).max(200_000),
  context: z.record(z.string(), z.unknown()).optional(),
  /**
   * Prior turns, oldest first, replayed to the model ahead of `prompt`. Set
   * server-side for chat; a direct caller could achieve the same by writing one
   * long prompt, so this grants no extra reach — it is capped like one.
   */
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(100_000) }))
    .max(40)
    .optional(),
})

export const createRunSchema = z.object({
  input: runInputSchema,
  /** Client-generated key; retries with the same key return the original run instead of creating a duplicate. */
  idempotencyKey: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/).optional(),
})

export const listRunsQuery = z.object({
  agentId: z.string().uuid().optional(),
  status: z.enum(['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL', 'SUCCEEDED', 'FAILED', 'TIMED_OUT', 'CANCELLED']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})

// --------------------------------------------------------------------- logs

export async function appendRunLog(
  run: { id: string; tenantId: string },
  level: LogLevel,
  message: string,
  data?: Record<string, unknown>,
  source = 'cloud',
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await prisma.agentRunLog.findFirst({ where: { agentRunId: run.id }, orderBy: { seq: 'desc' }, select: { seq: true } })
    try {
      return await prisma.agentRunLog.create({
        data: { tenantId: run.tenantId, agentRunId: run.id, seq: (last?.seq ?? 0) + 1, level, source, message: message.slice(0, 4000), data: data as Prisma.InputJsonValue | undefined },
      })
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
    }
  }
}

// ----------------------------------------------------------------- creation

type CreateOptions = { workflowExecutionId?: string; workflowStepKey?: string; conversationId?: string; db?: DbOrTx }

export async function createRun(ctx: TenantContext, agentId: string, body: z.infer<typeof createRunSchema>, opts: CreateOptions = {}) {
  assertPermission(ctx, 'RUN_CREATE')
  const initiatedById = actorUserId(ctx)
  if (!initiatedById) throw unprocessable('Runs must be initiated by a user or API key')

  if (body.idempotencyKey) {
    const existing = await prisma.agentRun.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: body.idempotencyKey } } })
    if (existing) {
      if (existing.agentId !== agentId) throw conflict('Idempotency key was already used for a different agent', 'IDEMPOTENCY_KEY_REUSED')
      return { run: existing, deduplicated: true }
    }
  }

  const agent = await prisma.agent.findFirst({ where: { id: agentId, tenantId: ctx.tenantId }, include: { connector: true } })
  if (!agent) throw notFound('Agent')
  if (agent.status !== 'ACTIVE' || !agent.publishedVersion) throw unprocessable(`Agent is ${agent.status.toLowerCase()}; only active, published agents can run`, 'AGENT_NOT_RUNNABLE')
  const policy = policyOf(agent)
  const maxChars = Math.min(policy.maxInputChars, await getSetting(ctx.tenantId, 'runs.maxInputChars'))
  if (body.input.prompt.length > maxChars) throw unprocessable(`Input exceeds ${maxChars} characters`, 'INPUT_TOO_LARGE')
  if (JSON.stringify(body.input.context ?? {}).length > 50_000) throw unprocessable('Context is too large', 'INPUT_TOO_LARGE')
  // Replayed turns are sent to the model on every call, so they are billed and
  // rate-limited like the prompt and share the same budget.
  const historyChars = (body.input.history ?? []).reduce((n, m) => n + m.content.length, 0)
  if (historyChars > maxChars * 4) throw unprocessable('Conversation history is too long; start a new conversation', 'HISTORY_TOO_LARGE')

  const active = await prisma.agentRun.count({ where: { tenantId: ctx.tenantId, status: { in: ACTIVE } } })
  if (active >= ENV.MAX_ACTIVE_RUNS_PER_TENANT) throw tooManyRequests('Too many runs are already queued or running for this tenant', 'RUN_QUOTA')

  const version = await prisma.agentVersion.findUniqueOrThrow({ where: { agentId_version: { agentId, version: agent.publishedVersion } } })
  if (agent.executionTarget === 'EDGE' && (!agent.connector || agent.connector.status === 'REVOKED')) {
    throw unprocessable('This edge agent has no usable connector', 'CONNECTOR_UNAVAILABLE')
  }

  try {
    const run = await prisma.$transaction(async (tx) => {
      const r = await tx.agentRun.create({
        data: {
          tenantId: ctx.tenantId, agentId, initiatedById, agentVersion: version.version, status: 'QUEUED',
          executionTarget: agent.executionTarget, connectorId: agent.executionTarget === 'EDGE' ? agent.connectorId : null,
          providerId: version.providerId, modelProvider: version.modelProvider, model: version.modelName,
          input: body.input as Prisma.InputJsonValue, idempotencyKey: body.idempotencyKey,
          workflowExecutionId: opts.workflowExecutionId, workflowStepKey: opts.workflowStepKey, conversationId: opts.conversationId,
        },
      })
      if (agent.executionTarget === 'CLOUD') {
        await enqueue({ tenantId: ctx.tenantId, type: 'agent_run.execute', payload: { runId: r.id }, idempotencyKey: `run:${r.id}`, maxAttempts: policy.maxRetries + 1 }, tx)
      }
      await audit(fromCtx(ctx, 'run.created', { entityType: 'AgentRun', entityId: r.id, metadata: { agentId, version: version.version, target: agent.executionTarget, workflowExecutionId: opts.workflowExecutionId } }), tx)
      return r
    })
    await appendRunLog(run, 'INFO', agent.executionTarget === 'CLOUD'
      ? `Run queued for cloud execution (agent v${version.version}, model ${version.modelName})`
      : `Run queued for edge execution; waiting for connector "${agent.connector?.name}" (${agent.connector?.status.toLowerCase()}) to claim it`)
    return { run, deduplicated: false }
  } catch (err) {
    // Concurrent request with the same idempotency key won the race.
    if (body.idempotencyKey && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const existing = await prisma.agentRun.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: body.idempotencyKey } } })
      if (existing) return { run: existing, deduplicated: true }
    }
    throw err
  }
}

// ------------------------------------------------------------------- reads

export function serializeRun(r: AgentRun & { agent?: { id: string; name: string } | null; initiatedBy?: { id: string; email: string; displayName: string | null } | null; connector?: { id: string; name: string } | null }) {
  return {
    id: r.id, status: r.status, executionTarget: r.executionTarget, agent: r.agent ?? { id: r.agentId }, agentVersion: r.agentVersion,
    model: r.model, modelProvider: r.modelProvider, providerId: r.providerId, connector: r.connector ?? (r.connectorId ? { id: r.connectorId } : null),
    initiatedBy: r.initiatedBy ?? { id: r.initiatedById }, input: r.input, output: r.output, error: r.error, errorCode: r.errorCode,
    attempt: r.attempt, promptTokens: r.promptTokens, completionTokens: r.completionTokens, costUsd: r.costUsd?.toString() ?? null,
    llmLatencyMs: r.llmLatencyMs, totalLatencyMs: r.totalLatencyMs, workflowExecutionId: r.workflowExecutionId, workflowStepKey: r.workflowStepKey,
    idempotencyKey: r.idempotencyKey, cancelRequestedAt: r.cancelRequestedAt, createdAt: r.createdAt, startedAt: r.startedAt, finishedAt: r.finishedAt, updatedAt: r.updatedAt,
  }
}

const runIncludes = {
  agent: { select: { id: true, name: true } },
  initiatedBy: { select: { id: true, email: true, displayName: true } },
  connector: { select: { id: true, name: true } },
} as const

export async function listRuns(ctx: TenantContext, p: Pagination, f: z.infer<typeof listRunsQuery>) {
  assertPermission(ctx, 'RUN_READ')
  const where: Prisma.AgentRunWhereInput = {
    tenantId: ctx.tenantId,
    ...(f.agentId ? { agentId: f.agentId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.agentRun.findMany({ where, orderBy: sortBy(p, ['createdAt', 'finishedAt', 'totalLatencyMs'] as const, 'createdAt'), ...pageArgs(p), include: runIncludes }),
    prisma.agentRun.count({ where }),
  ])
  return { data: rows.map(serializeRun), meta: pageMeta(p, total) }
}

export async function getRun(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'RUN_READ')
  const r = await prisma.agentRun.findFirst({ where: { id, tenantId: ctx.tenantId }, include: { ...runIncludes, spans: { orderBy: { startedAt: 'asc' }, take: 100 } } })
  if (!r) throw notFound('Run')
  return { ...serializeRun(r), spans: r.spans.map((s) => ({ id: s.id, name: s.name, startedAt: s.startedAt, durationMs: s.durationMs, status: s.status, attributes: s.attributes })) }
}

export async function getRunLogs(ctx: TenantContext, id: string, afterSeq: number, limit: number) {
  assertPermission(ctx, 'RUN_READ')
  const run = await prisma.agentRun.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, status: true } })
  if (!run) throw notFound('Run')
  const logs = await prisma.agentRunLog.findMany({ where: { agentRunId: id, tenantId: ctx.tenantId, seq: { gt: afterSeq } }, orderBy: { seq: 'asc' }, take: limit })
  return { data: logs.map((l) => ({ seq: l.seq, level: l.level, source: l.source, message: l.message, data: l.data, createdAt: l.createdAt })), meta: { runStatus: run.status, nextAfterSeq: logs.at(-1)?.seq ?? afterSeq } }
}

export async function cancelRun(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'RUN_CANCEL')
  const r = await prisma.agentRun.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!r) throw notFound('Run')
  if (TERMINAL.includes(r.status)) throw conflict(`Run already ${r.status.toLowerCase()}`, 'RUN_FINISHED')
  if (r.status === 'QUEUED' && !r.claimedAt) {
    // Not started anywhere: cancel immediately (conditional update avoids racing a claim).
    const done = await prisma.agentRun.updateMany({ where: { id, status: 'QUEUED', claimedAt: null }, data: { status: 'CANCELLED', cancelRequestedAt: new Date(), finishedAt: new Date(), error: 'Cancelled before execution', errorCode: 'CANCELLED' } })
    if (done.count === 1) {
      await prisma.job.updateMany({ where: { tenantId: ctx.tenantId, idempotencyKey: `run:${id}`, status: { in: ['QUEUED', 'RETRYING'] } }, data: { status: 'CANCELLED', finishedAt: new Date() } })
      await appendRunLog(r, 'WARN', 'Run cancelled before execution started')
      await audit(fromCtx(ctx, 'run.cancelled', { entityType: 'AgentRun', entityId: id }))
      await afterTerminal(id)
      return getRun(ctx, id)
    }
  }
  // Running: request cooperative cancellation; the executor/connector observes it.
  await prisma.agentRun.update({ where: { id }, data: { cancelRequestedAt: new Date() } })
  await appendRunLog(r, 'WARN', 'Cancellation requested')
  await audit(fromCtx(ctx, 'run.cancel_requested', { entityType: 'AgentRun', entityId: id }))
  return getRun(ctx, id)
}

// ---------------------------------------------------------------- finalize

export type RunOutcome =
  | { status: 'SUCCEEDED'; output: Prisma.InputJsonValue; promptTokens?: number; completionTokens?: number; llmLatencyMs?: number }
  | { status: 'FAILED' | 'TIMED_OUT' | 'CANCELLED'; error: string; errorCode: string }

/**
 * Single place a run reaches a terminal state. Conditional on the run still
 * being non-terminal, so duplicate deliveries (retries, a connector replaying a
 * report) cannot flip a finished run.
 */
export async function finalizeRun(runId: string, outcome: RunOutcome, extraWhere: Prisma.AgentRunWhereInput = {}): Promise<boolean> {
  const run = await prisma.agentRun.findUnique({ where: { id: runId } })
  if (!run || TERMINAL.includes(run.status)) return false
  const finishedAt = new Date()
  const totalLatencyMs = run.startedAt ? finishedAt.getTime() - run.startedAt.getTime() : null
  const updated = await prisma.agentRun.updateMany({
    where: { id: runId, status: { in: ACTIVE }, ...extraWhere },
    data:
      outcome.status === 'SUCCEEDED'
        ? { status: 'SUCCEEDED', output: outcome.output, promptTokens: outcome.promptTokens ?? 0, completionTokens: outcome.completionTokens ?? 0, llmLatencyMs: outcome.llmLatencyMs, totalLatencyMs, finishedAt, leaseExpiresAt: null, error: null, errorCode: null }
        : { status: outcome.status, error: outcome.error.slice(0, 2000), errorCode: outcome.errorCode, totalLatencyMs, finishedAt, leaseExpiresAt: null },
  })
  if (updated.count !== 1) return false
  await prisma.agent.update({ where: { id: run.agentId }, data: { lastRunAt: finishedAt } })
  if (outcome.status === 'SUCCEEDED' && (outcome.promptTokens || outcome.completionTokens)) {
    await prisma.usageRecord.createMany({
      data: [
        { tenantId: run.tenantId, type: 'MODEL_INPUT_TOKENS', quantity: outcome.promptTokens ?? 0, unit: 'tokens', sourceType: 'AgentRun', sourceId: run.id },
        { tenantId: run.tenantId, type: 'MODEL_OUTPUT_TOKENS', quantity: outcome.completionTokens ?? 0, unit: 'tokens', sourceType: 'AgentRun', sourceId: run.id },
      ],
    })
  }
  metrics.inc('agent_runs_total', { status: outcome.status, target: run.executionTarget })
  if (totalLatencyMs !== null) metrics.observe('agent_run_duration_ms', totalLatencyMs, { target: run.executionTarget })
  await afterTerminal(runId)
  return true
}

async function afterTerminal(runId: string) {
  const run = await prisma.agentRun.findUnique({ where: { id: runId }, include: { agent: { select: { name: true } } } })
  if (!run) return
  if (run.conversationId) await writeAssistantTurn(run)
  if (run.workflowExecutionId) {
    await enqueue({ tenantId: run.tenantId, type: 'workflow.advance', payload: { executionId: run.workflowExecutionId }, idempotencyKey: `wf-advance:${run.workflowExecutionId}:${run.id}` })
  }
  await publish({ type: 'agent_run.finished', tenantId: run.tenantId, runId: run.id, agentName: run.agent.name, status: run.status, initiatedById: run.initiatedById })
}

/**
 * Writes the agent's turn into the chat thread. finalizeRun() only reaches here
 * on the transition into a terminal state, but a retried job or a connector
 * replaying a report can still arrive twice, so the message is keyed on the run
 * and a second attempt is a no-op rather than a duplicate bubble.
 *
 * A failed run still produces a turn: silence in a chat window is the one
 * outcome a user cannot act on.
 */
async function writeAssistantTurn(run: { id: string; tenantId: string; conversationId: string | null; status: string; output: Prisma.JsonValue; error: string | null; errorCode: string | null }) {
  if (!run.conversationId) return
  const existing = await prisma.message.findFirst({ where: { conversationId: run.conversationId, metadata: { path: ['runId'], equals: run.id } }, select: { id: true } })
  if (existing) return
  const text =
    run.status === 'SUCCEEDED'
      ? ((run.output as { text?: unknown } | null)?.text ?? '')
      : run.status === 'CANCELLED'
        ? 'This reply was cancelled.'
        : `The agent could not answer: ${run.error ?? run.status.toLowerCase()}`
  await prisma.$transaction([
    prisma.message.create({
      data: {
        tenantId: run.tenantId,
        conversationId: run.conversationId,
        role: run.status === 'SUCCEEDED' ? 'ASSISTANT' : 'SYSTEM',
        content: typeof text === 'string' && text.length ? text.slice(0, 500_000) : '(the agent returned an empty answer)',
        metadata: { runId: run.id, status: run.status, errorCode: run.errorCode ?? null },
      },
    }),
    prisma.conversation.update({ where: { id: run.conversationId }, data: { updatedAt: new Date() } }),
  ])
}
