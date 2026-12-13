import type { Prisma } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { DeferError, NonRetryableError } from '../../infrastructure/queue/job-queue'
import type { ClaimedJob } from '../../application/ports/job-queue'
import { createAdapter } from '../../infrastructure/providers/adapters'
import { ProviderError } from '../../infrastructure/providers/types'
import { circuitOpen, connectionFor, recordProviderOutcome } from '../providers/providers.service'
import { getSetting } from '../tenants/tenants.service'
import { policyOf } from '../agents/agents.service'
import { appendRunLog, finalizeRun, TERMINAL } from './runs.service'
import logger from '../../config/logger'

/**
 * Job handler for `agent_run.execute` (CLOUD target). Idempotent: a re-delivered
 * job for a finished run is a no-op; a run left RUNNING by a crashed worker is
 * re-executed (at-least-once) and finalized exactly once by finalizeRun().
 */
export async function executeAgentRun(job: ClaimedJob): Promise<Prisma.InputJsonValue> {
  const { runId } = job.payload as { runId: string }
  const run = await prisma.agentRun.findFirst({ where: { id: runId, tenantId: job.tenantId }, include: { agent: true } })
  if (!run) throw new NonRetryableError('Run not found for tenant')
  if (TERMINAL.includes(run.status)) return { skipped: `run already ${run.status}` }
  if (run.executionTarget !== 'CLOUD') throw new NonRetryableError('Edge runs are executed by connectors')

  // The agent was runnable when the run was queued; it may not be now. A job
  // can sit in the queue (or back off and retry) for minutes, and a pause is an
  // instruction to stop doing work, not just to stop accepting new work.
  if (run.agent.status !== 'ACTIVE') {
    await appendRunLog(run, 'WARN', `Agent is ${run.agent.status.toLowerCase()}; run will not be executed`)
    await finalizeRun(run.id, { status: 'CANCELLED', error: `Agent is ${run.agent.status.toLowerCase()}`, errorCode: 'AGENT_NOT_RUNNABLE' })
    return { cancelled: 'agent not active' }
  }

  if (run.cancelRequestedAt) {
    await finalizeRun(run.id, { status: 'CANCELLED', error: 'Cancelled before execution', errorCode: 'CANCELLED' })
    return { cancelled: true }
  }

  const policy = policyOf(run.agent)
  const [agentRunning, tenantRunning, tenantMax] = await Promise.all([
    prisma.agentRun.count({ where: { agentId: run.agentId, status: 'RUNNING', id: { not: run.id } } }),
    prisma.agentRun.count({ where: { tenantId: run.tenantId, status: 'RUNNING', id: { not: run.id } } }),
    getSetting(run.tenantId, 'runs.maxConcurrent'),
  ])
  if (agentRunning >= policy.maxConcurrentRuns || tenantRunning >= tenantMax) {
    throw new DeferError('concurrency limit reached', 3_000)
  }

  const provider = run.providerId ? await prisma.modelProvider.findFirst({ where: { id: run.providerId, tenantId: run.tenantId } }) : null
  if (!provider || !provider.isEnabled) {
    await appendRunLog(run, 'ERROR', 'Model provider is missing or disabled')
    await finalizeRun(run.id, { status: 'FAILED', error: 'Model provider is missing or disabled', errorCode: 'PROVIDER_UNAVAILABLE' })
    return { failed: 'provider unavailable' }
  }
  if (circuitOpen(provider)) {
    await appendRunLog(run, 'WARN', `Provider "${provider.name}" circuit is open after repeated failures; execution deferred`)
    throw new DeferError('provider circuit open', 15_000)
  }

  const version = await prisma.agentVersion.findUniqueOrThrow({ where: { agentId_version: { agentId: run.agentId, version: run.agentVersion ?? 0 } } })
  const started = new Date()
  const claim = await prisma.agentRun.updateMany({
    where: { id: run.id, status: { in: ['QUEUED', 'RUNNING'] } },
    data: { status: 'RUNNING', startedAt: run.startedAt ?? started, attempt: { increment: 1 }, claimedAt: started },
  })
  if (claim.count !== 1) return { skipped: 'run state changed' }
  await appendRunLog(run, 'INFO', `Execution attempt ${run.attempt + 1} started on cloud worker`, { provider: provider.name, model: run.model })

  // Cooperative cancellation: poll the flag while the provider call is in flight.
  const abort = new AbortController()
  const poll = setInterval(async () => {
    const r = await prisma.agentRun.findUnique({ where: { id: run.id }, select: { cancelRequestedAt: true } }).catch(() => null)
    if (r?.cancelRequestedAt) abort.abort()
  }, 1000)
  poll.unref()

  const input = run.input as { prompt: string; context?: Record<string, unknown>; history?: { role: 'user' | 'assistant'; content: string }[] }
  const timeoutMs = Math.min(policy.timeoutMs, provider.timeoutMs)
  const llmStart = performance.now()
  try {
    const adapter = createAdapter(await connectionFor(provider))
    const result = await adapter.complete({
      model: run.model,
      system: version.instructions,
      // Prior turns go in as real messages rather than being flattened into the
      // prompt, so the model treats a chat as a conversation and the provider
      // can account for the turns separately.
      messages: [
        ...(input.history ?? []),
        { role: 'user' as const, content: input.context ? `${input.prompt}\n\nContext (JSON):\n${JSON.stringify(input.context)}` : input.prompt },
      ],
      maxTokens: policy.maxOutputTokens,
      temperature: (version.modelConfig as { temperature?: number } | null)?.temperature,
      timeoutMs,
      signal: abort.signal,
    })
    const llmLatencyMs = Math.round(performance.now() - llmStart)
    await recordProviderOutcome(provider.id, true)
    await prisma.traceSpan.create({
      data: { tenantId: run.tenantId, agentRunId: run.id, name: 'llm.complete', startedAt: new Date(Date.now() - llmLatencyMs), durationMs: llmLatencyMs, status: 'OK', attributes: { provider: provider.type, model: run.model, promptTokens: result.promptTokens, completionTokens: result.completionTokens } },
    })
    await appendRunLog(run, 'INFO', `Model responded in ${llmLatencyMs} ms (${result.promptTokens} in / ${result.completionTokens} out tokens)`, { finishReason: result.finishReason })
    await finalizeRun(run.id, { status: 'SUCCEEDED', output: { text: result.text, finishReason: result.finishReason }, promptTokens: result.promptTokens, completionTokens: result.completionTokens, llmLatencyMs })
    return { status: 'SUCCEEDED' }
  } catch (err) {
    const e = err as Error
    const llmLatencyMs = Math.round(performance.now() - llmStart)
    await prisma.traceSpan.create({ data: { tenantId: run.tenantId, agentRunId: run.id, name: 'llm.complete', startedAt: new Date(Date.now() - llmLatencyMs), durationMs: llmLatencyMs, status: 'ERROR', attributes: { provider: provider.type, model: run.model } } }).catch(() => undefined)
    if (abort.signal.aborted) {
      await appendRunLog(run, 'WARN', 'Run cancelled during execution')
      await finalizeRun(run.id, { status: 'CANCELLED', error: 'Cancelled during execution', errorCode: 'CANCELLED' })
      return { cancelled: true }
    }
    const isProvider = e instanceof ProviderError
    const timedOut = isProvider && /timed out/i.test(e.message)
    const retryable = isProvider ? e.retryable : false
    await recordProviderOutcome(provider.id, false, e.message)
    const lastAttempt = job.attempts >= job.maxAttempts
    if (retryable && !lastAttempt) {
      await prisma.agentRun.update({ where: { id: run.id }, data: { status: 'QUEUED' } })
      await appendRunLog(run, 'WARN', `Attempt failed (${e.message}); will retry`)
      throw e // job queue applies backoff
    }
    const message = isProvider ? e.message : 'Internal error while executing the run'
    if (!isProvider) logger.error({ err: e, runId: run.id }, 'run execution error')
    await appendRunLog(run, 'ERROR', message)
    await finalizeRun(run.id, { status: timedOut ? 'TIMED_OUT' : 'FAILED', error: message, errorCode: timedOut ? 'TIMEOUT' : isProvider ? `PROVIDER_${e.status ?? 'ERROR'}` : 'INTERNAL' })
    return { status: timedOut ? 'TIMED_OUT' : 'FAILED' }
  } finally {
    clearInterval(poll)
  }
}
