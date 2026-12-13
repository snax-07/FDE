import { z } from 'zod'
import { Prisma, type WorkflowExecution } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { conflict, notFound, unprocessable } from '../../domain/errors'
import { actorUserId, assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { enqueue, NonRetryableError } from '../../infrastructure/queue/job-queue'
import type { ClaimedJob } from '../../application/ports/job-queue'
import { pageArgs, pageMeta, sortBy, type Pagination } from '../../http/validation'
import { publish } from '../../events/publishers'
import { createRun, TERMINAL } from '../runs/runs.service'

// ------------------------------------------------------------- definitions

const stepKey = z.string().trim().min(1).max(40).regex(/^[a-z][a-z0-9_]*$/, 'Step keys are lowercase identifiers')
const agentStep = z.object({
  key: stepKey,
  type: z.literal('agent'),
  name: z.string().trim().max(80).optional(),
  agentId: z.string().uuid(),
  /** Template. Supports {{input.prompt}} and {{steps.<key>.output}}. */
  prompt: z.string().min(1).max(20_000),
})
const approvalStep = z.object({
  key: stepKey,
  type: z.literal('approval'),
  name: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  expiresInHours: z.number().int().min(1).max(720).default(72),
})
export const definitionSchema = z
  .object({ steps: z.array(z.discriminatedUnion('type', [agentStep, approvalStep])).min(1).max(20) })
  .superRefine((d, ctx) => {
    const seen = new Set<string>()
    d.steps.forEach((s, i) => {
      if (seen.has(s.key)) ctx.addIssue({ code: 'custom', path: ['steps', i, 'key'], message: 'Duplicate step key' })
      seen.add(s.key)
      if (s.type === 'agent') {
        for (const m of s.prompt.matchAll(/\{\{\s*steps\.([a-z0-9_]+)\.output\s*\}\}/g)) {
          if (!seen.has(m[1]) || m[1] === s.key) ctx.addIssue({ code: 'custom', path: ['steps', i, 'prompt'], message: `References step "${m[1]}" which does not run before this step` })
        }
      }
    })
  })
export type Definition = z.infer<typeof definitionSchema>

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  definition: definitionSchema,
})
export const updateWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  definition: definitionSchema.optional(),
})
export const executeSchema = z.object({
  input: z.object({ prompt: z.string().max(100_000).default('') }).default({ prompt: '' }),
  idempotencyKey: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/).optional(),
})

async function assertAgentsBelongToTenant(ctx: TenantContext, d: Definition) {
  const ids = [...new Set(d.steps.flatMap((s) => (s.type === 'agent' ? [s.agentId] : [])))]
  if (!ids.length) return
  const found = await prisma.agent.count({ where: { tenantId: ctx.tenantId, id: { in: ids }, status: { not: 'ARCHIVED' } } })
  if (found !== ids.length) throw unprocessable('One or more steps reference an agent that does not exist in this tenant', 'UNKNOWN_AGENT')
}

async function loadWorkflow(ctx: TenantContext, id: string) {
  const w = await prisma.workflow.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!w) throw notFound('Workflow')
  return w
}

/**
 * The one shape a workflow list item is returned in, used by both the list and
 * the mutations that create or change one — a client rendering the response of
 * a save should not get a thinner object than the list gives it.
 */
function serializeWorkflow(
  w: { id: string; name: string; description: string | null; status: string; version: number; definition: unknown; createdAt: Date; updatedAt: Date },
  executionCount: number,
  createdBy: { email: string; displayName: string | null } | null,
) {
  return {
    id: w.id, name: w.name, description: w.description, status: w.status, version: w.version,
    stepCount: (w.definition as Definition).steps?.length ?? 0,
    executionCount, createdBy, createdAt: w.createdAt, updatedAt: w.updatedAt,
  }
}

export async function listWorkflows(ctx: TenantContext, p: Pagination, status?: string) {
  const where: Prisma.WorkflowWhereInput = {
    tenantId: ctx.tenantId,
    ...(status ? { status: status as never } : { status: { not: 'ARCHIVED' } }),
    ...(p.q ? { name: { contains: p.q, mode: 'insensitive' } } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.workflow.findMany({ where, orderBy: sortBy(p, ['name', 'createdAt', 'updatedAt'] as const, 'updatedAt'), ...pageArgs(p), include: { _count: { select: { executions: true } }, createdBy: { select: { email: true, displayName: true } } } }),
    prisma.workflow.count({ where }),
  ])
  return { data: rows.map((w) => serializeWorkflow(w, w._count.executions, w.createdBy)), meta: pageMeta(p, total) }
}

export async function getWorkflow(ctx: TenantContext, id: string) {
  const w = await loadWorkflow(ctx, id)
  return w
}

export async function createWorkflow(ctx: TenantContext, input: z.infer<typeof createWorkflowSchema>) {
  assertPermission(ctx, 'WORKFLOW_CREATE')
  await assertAgentsBelongToTenant(ctx, input.definition)
  const createdById = actorUserId(ctx)
  if (!createdById) throw unprocessable('Workflows must be created by a user')
  return prisma.$transaction(async (tx) => {
    const w = await tx.workflow.create({ data: { tenantId: ctx.tenantId, createdById, name: input.name, description: input.description, definition: input.definition as Prisma.InputJsonValue }, include: { createdBy: { select: { email: true, displayName: true } } } })
    await audit(fromCtx(ctx, 'workflow.created', { entityType: 'Workflow', entityId: w.id, metadata: { name: w.name, steps: input.definition.steps.length } }), tx)
    return serializeWorkflow(w, 0, w.createdBy)
  })
}

export async function updateWorkflow(ctx: TenantContext, id: string, input: z.infer<typeof updateWorkflowSchema>) {
  assertPermission(ctx, 'WORKFLOW_UPDATE')
  const w = await loadWorkflow(ctx, id)
  if (w.status === 'ARCHIVED') throw unprocessable('Archived workflows cannot be edited')
  if (input.definition) await assertAgentsBelongToTenant(ctx, input.definition)
  return prisma.$transaction(async (tx) => {
    const u = await tx.workflow.update({
      where: { id },
      data: { name: input.name, description: input.description, ...(input.definition ? { definition: input.definition as Prisma.InputJsonValue, version: { increment: 1 } } : {}) },
    })
    await audit(fromCtx(ctx, 'workflow.updated', { entityType: 'Workflow', entityId: id, metadata: { fields: Object.keys(input), version: u.version } }), tx)
    return u
  })
}

export async function setWorkflowStatus(ctx: TenantContext, id: string, status: 'ACTIVE' | 'DISABLED' | 'ARCHIVED') {
  assertPermission(ctx, status === 'ARCHIVED' ? 'WORKFLOW_DELETE' : 'WORKFLOW_UPDATE')
  const w = await loadWorkflow(ctx, id)
  if (w.status === 'ARCHIVED') throw unprocessable('Workflow is archived')
  return prisma.$transaction(async (tx) => {
    const u = await tx.workflow.update({ where: { id }, data: { status, archivedAt: status === 'ARCHIVED' ? new Date() : undefined } })
    await audit(fromCtx(ctx, `workflow.${status.toLowerCase()}`, { entityType: 'Workflow', entityId: id }), tx)
    return u
  })
}

// --------------------------------------------------------------- execution

export async function executeWorkflow(ctx: TenantContext, id: string, body: z.infer<typeof executeSchema>) {
  assertPermission(ctx, 'WORKFLOW_EXECUTE')
  const triggeredById = actorUserId(ctx)
  if (body.idempotencyKey) {
    const existing = await prisma.workflowExecution.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: body.idempotencyKey } } })
    if (existing) {
      if (existing.workflowId !== id) throw conflict('Idempotency key was already used for a different workflow', 'IDEMPOTENCY_KEY_REUSED')
      return { execution: existing, deduplicated: true }
    }
  }
  const w = await loadWorkflow(ctx, id)
  if (w.status !== 'ACTIVE') throw unprocessable('Only active workflows can be executed', 'WORKFLOW_NOT_ACTIVE')
  const def = definitionSchema.parse(w.definition)
  try {
    const execution = await prisma.$transaction(async (tx) => {
      const e = await tx.workflowExecution.create({
        data: {
          tenantId: ctx.tenantId, workflowId: w.id, workflowVersion: w.version, triggeredById, idempotencyKey: body.idempotencyKey,
          input: body.input as Prisma.InputJsonValue,
          steps: { create: def.steps.map((s, i) => ({ stepKey: s.key, stepType: s.type, position: i })) },
        },
      })
      await enqueue({ tenantId: ctx.tenantId, type: 'workflow.advance', payload: { executionId: e.id }, idempotencyKey: `wf-start:${e.id}` }, tx)
      await audit(fromCtx(ctx, 'workflow.executed', { entityType: 'WorkflowExecution', entityId: e.id, metadata: { workflowId: w.id, version: w.version } }), tx)
      return e
    })
    return { execution, deduplicated: false }
  } catch (err) {
    // Concurrent request with the same idempotency key won the race.
    if (body.idempotencyKey && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const existing = await prisma.workflowExecution.findUnique({ where: { tenantId_idempotencyKey: { tenantId: ctx.tenantId, idempotencyKey: body.idempotencyKey } } })
      if (existing) return { execution: existing, deduplicated: true }
    }
    throw err
  }
}

function render(template: string, input: { prompt?: string }, outputs: Record<string, string>) {
  return template
    .replace(/\{\{\s*input\.prompt\s*\}\}/g, input.prompt ?? '')
    .replace(/\{\{\s*steps\.([a-z0-9_]+)\.output\s*\}\}/g, (_m, k: string) => outputs[k] ?? '')
}

/** Approval requests are stored and rendered in the UI; step outputs can be
 *  hundreds of KB each, so only a readable excerpt is kept with the request. */
function previewOutputs(outputs: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, v.length > 2_000 ? `${v.slice(0, 2_000)}…` : v]))
}

function outputText(o: Prisma.JsonValue | null): string {
  if (o && typeof o === 'object' && !Array.isArray(o) && typeof (o as { text?: unknown }).text === 'string') return (o as { text: string }).text
  return o === null ? '' : JSON.stringify(o)
}

async function finishExecution(e: WorkflowExecution & { workflow: { name: string } }, status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED', data: { output?: Prisma.InputJsonValue; error?: string }) {
  const r = await prisma.workflowExecution.updateMany({
    where: { id: e.id, status: { in: ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'] } },
    data: { status, finishedAt: new Date(), output: data.output, error: data.error },
  })
  if (r.count === 1) {
    await audit({ tenantId: e.tenantId, actorType: 'system', action: `workflow.execution.${status.toLowerCase()}`, entityType: 'WorkflowExecution', entityId: e.id, metadata: data.error ? { error: data.error } : undefined })
    await publish({ type: 'workflow_execution.finished', tenantId: e.tenantId, executionId: e.id, workflowName: e.workflow.name, status, triggeredById: e.triggeredById })
  }
}

/**
 * Workflow engine step. Driven by `workflow.advance` jobs that are enqueued on
 * start, when an agent run finishes, and when an approval is decided. Each
 * invocation moves the execution forward as far as it can and then stops.
 * Every side effect is idempotent (run idempotency key per step, approval
 * looked up before creation), so duplicate or concurrent advances are safe.
 */
export async function advanceWorkflow(job: ClaimedJob) {
  const { executionId } = job.payload as { executionId: string }
  const e = await prisma.workflowExecution.findFirst({ where: { id: executionId, tenantId: job.tenantId }, include: { workflow: true, steps: { orderBy: { position: 'asc' } } } })
  if (!e) throw new NonRetryableError('Execution not found for tenant')
  if (['SUCCEEDED', 'FAILED', 'CANCELLED', 'TIMED_OUT'].includes(e.status)) return { skipped: e.status }

  const def = definitionSchema.parse(e.workflow.definition)
  const input = (e.input ?? {}) as { prompt?: string }
  const outputs: Record<string, string> = {}
  if (!e.startedAt) await prisma.workflowExecution.update({ where: { id: e.id }, data: { startedAt: new Date(), status: 'RUNNING' } })

  for (const step of e.steps) {
    const spec = def.steps.find((s) => s.key === step.stepKey)
    if (!spec) {
      await finishExecution(e, 'FAILED', { error: `Step ${step.stepKey} missing from definition` })
      return { failed: true }
    }
    if (step.status === 'SUCCEEDED' || step.status === 'SKIPPED') {
      outputs[step.stepKey] = outputText(step.output)
      continue
    }

    if (spec.type === 'agent') {
      if (step.status === 'PENDING') {
        if (!e.triggeredById) {
          await finishExecution(e, 'FAILED', { error: 'Execution has no initiating user' })
          return { failed: true }
        }
        const member = await prisma.tenantMembership.findUnique({
          where: { tenantId_userId: { tenantId: e.tenantId, userId: e.triggeredById } },
          include: { tenant: true, role: { select: { key: true, permissions: { where: { allowed: true }, select: { permission: true } } } } },
        })
        if (!member || member.status !== 'ACTIVE') {
          await finishExecution(e, 'FAILED', { error: 'The user who started this workflow is no longer a member' })
          return { failed: true }
        }
        // The engine acts *as* the triggering user, so it carries exactly the
        // permissions that user holds right now. Granting RUN_CREATE here would
        // let a role with WORKFLOW_EXECUTE but no RUN_CREATE start agent runs
        // through a workflow, and would keep running for a user who has since
        // been demoted.
        const permissions = new Set(member.role.permissions.map((rp) => rp.permission))
        if (!permissions.has('RUN_CREATE')) {
          await finishExecution(e, 'FAILED', { error: 'The user who started this workflow may no longer start agent runs' })
          return { failed: true }
        }
        const ctx: TenantContext = { tenantId: e.tenantId, tenantSlug: member.tenant.slug, actor: { type: 'user', userId: e.triggeredById, membershipId: member.id, roleKey: member.role.key }, permissions }
        const prompt = render(spec.prompt, input, outputs)
        try {
          const { run } = await createRun(ctx, spec.agentId, { input: { prompt: prompt || '(empty)' }, idempotencyKey: `wf:${e.id}:${step.stepKey}` }, { workflowExecutionId: e.id, workflowStepKey: step.stepKey })
          await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'RUNNING', agentRunId: run.id, startedAt: new Date(), input: { prompt } } })
          await prisma.workflowExecution.update({ where: { id: e.id }, data: { status: 'RUNNING' } })
        } catch (err) {
          const msg = (err as Error).message
          await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'FAILED', error: msg, finishedAt: new Date() } })
          await finishExecution(e, 'FAILED', { error: `Step ${step.stepKey}: ${msg}` })
          return { failed: true }
        }
        return { waiting: 'agent_run' }
      }
      // RUNNING: inspect the linked run.
      const run = step.agentRunId ? await prisma.agentRun.findUnique({ where: { id: step.agentRunId } }) : null
      if (!run) {
        await finishExecution(e, 'FAILED', { error: `Run for step ${step.stepKey} disappeared` })
        return { failed: true }
      }
      if (!TERMINAL.includes(run.status)) return { waiting: 'agent_run' }
      if (run.status !== 'SUCCEEDED') {
        await prisma.workflowStep.update({ where: { id: step.id }, data: { status: run.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED', error: run.error, finishedAt: new Date() } })
        await finishExecution(e, run.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED', { error: `Step ${step.stepKey} ${run.status.toLowerCase()}: ${run.error ?? ''}`.trim() })
        return { failed: true }
      }
      await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'SUCCEEDED', output: run.output ?? Prisma.JsonNull, finishedAt: new Date() } })
      outputs[step.stepKey] = outputText(run.output)
      continue
    }

    // approval step
    let approval = await prisma.approvalRequest.findFirst({ where: { tenantId: e.tenantId, workflowExecutionId: e.id, requestedFor: step.stepKey } })
    if (!approval) {
      approval = await prisma.approvalRequest.create({
        data: {
          tenantId: e.tenantId, workflowExecutionId: e.id, requestedFor: step.stepKey, reason: spec.title,
          requestedPayload: { description: spec.description ?? null, previousOutputs: previewOutputs(outputs) },
          expiresAt: new Date(Date.now() + spec.expiresInHours * 3_600_000),
        },
      })
      await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'WAITING_FOR_APPROVAL', startedAt: new Date() } })
      await prisma.workflowExecution.update({ where: { id: e.id }, data: { status: 'WAITING_FOR_APPROVAL' } })
      return { waiting: 'approval' }
    }
    if (approval.status === 'PENDING') return { waiting: 'approval' }
    if (approval.status === 'APPROVED') {
      await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'SUCCEEDED', output: { decision: 'APPROVED', note: approval.decisionNote }, finishedAt: new Date() } })
      await prisma.workflowExecution.update({ where: { id: e.id }, data: { status: 'RUNNING' } })
      outputs[step.stepKey] = approval.decisionNote ?? 'approved'
      continue
    }
    await prisma.workflowStep.update({ where: { id: step.id }, data: { status: 'FAILED', error: `Approval ${approval.status.toLowerCase()}`, finishedAt: new Date() } })
    await finishExecution(e, approval.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED', { error: `Approval "${spec.title}" was ${approval.status.toLowerCase()}${approval.decisionNote ? `: ${approval.decisionNote}` : ''}` })
    return { failed: true }
  }

  const last = e.steps.at(-1)
  await finishExecution(e, 'SUCCEEDED', { output: { text: last ? outputs[last.stepKey] ?? '' : '', steps: outputs } })
  return { status: 'SUCCEEDED' }
}

export async function listExecutions(ctx: TenantContext, p: Pagination, workflowId?: string) {
  const where: Prisma.WorkflowExecutionWhereInput = { tenantId: ctx.tenantId, ...(workflowId ? { workflowId } : {}) }
  const [rows, total] = await Promise.all([
    prisma.workflowExecution.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(p), include: { workflow: { select: { id: true, name: true } }, triggeredBy: { select: { email: true, displayName: true } } } }),
    prisma.workflowExecution.count({ where }),
  ])
  return { data: rows.map((r) => ({ id: r.id, status: r.status, workflow: r.workflow, workflowVersion: r.workflowVersion, triggeredBy: r.triggeredBy, error: r.error, createdAt: r.createdAt, startedAt: r.startedAt, finishedAt: r.finishedAt })), meta: pageMeta(p, total) }
}

export async function getExecution(ctx: TenantContext, id: string) {
  const e = await prisma.workflowExecution.findFirst({
    where: { id, tenantId: ctx.tenantId },
    include: {
      workflow: { select: { id: true, name: true } },
      triggeredBy: { select: { email: true, displayName: true } },
      steps: { orderBy: { position: 'asc' } },
      approvals: { include: { decidedBy: { select: { email: true, displayName: true } } } },
    },
  })
  if (!e) throw notFound('Execution')
  return e
}

export async function cancelExecution(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'WORKFLOW_EXECUTE')
  const e = await prisma.workflowExecution.findFirst({ where: { id, tenantId: ctx.tenantId }, include: { workflow: true } })
  if (!e) throw notFound('Execution')
  if (!['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'].includes(e.status)) throw conflict('Execution already finished')
  await prisma.$transaction(async (tx) => {
    await tx.workflowExecution.update({ where: { id }, data: { cancelRequestedAt: new Date() } })
    await tx.approvalRequest.updateMany({ where: { workflowExecutionId: id, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: new Date() } })
    await tx.agentRun.updateMany({ where: { workflowExecutionId: id, status: { in: ['QUEUED', 'RUNNING'] } }, data: { cancelRequestedAt: new Date() } })
    await tx.workflowStep.updateMany({ where: { executionId: id, status: { in: ['PENDING', 'RUNNING', 'WAITING_FOR_APPROVAL'] } }, data: { status: 'CANCELLED', finishedAt: new Date() } })
    await audit(fromCtx(ctx, 'workflow.execution.cancel_requested', { entityType: 'WorkflowExecution', entityId: id }), tx)
  })
  await finishExecution(e, 'CANCELLED', { error: 'Cancelled by user' })
  return getExecution(ctx, id)
}

// --------------------------------------------------------------- approvals

export async function listApprovals(ctx: TenantContext, status?: string) {
  const rows = await prisma.approvalRequest.findMany({
    where: { tenantId: ctx.tenantId, ...(status ? { status: status as never } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { decidedBy: { select: { email: true, displayName: true } }, workflowExecution: { select: { id: true, workflow: { select: { id: true, name: true } } } } },
  })
  return rows
}

export async function decideApproval(ctx: TenantContext, id: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
  assertPermission(ctx, 'WORKFLOW_APPROVE')
  const a = await prisma.approvalRequest.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!a) throw notFound('Approval')
  if (a.status !== 'PENDING') throw conflict(`Approval already ${a.status.toLowerCase()}`)
  if (a.expiresAt && a.expiresAt <= new Date()) throw conflict('Approval has expired')
  const decidedById = actorUserId(ctx)
  const r = await prisma.$transaction(async (tx) => {
    const u = await tx.approvalRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: decision, decisionNote: note, decidedById, decidedAt: new Date() } })
    if (u.count !== 1) throw conflict('Approval was decided concurrently')
    if (a.workflowExecutionId) await enqueue({ tenantId: ctx.tenantId, type: 'workflow.advance', payload: { executionId: a.workflowExecutionId }, idempotencyKey: `wf-approval:${id}` }, tx)
    await audit(fromCtx(ctx, `approval.${decision.toLowerCase()}`, { entityType: 'ApprovalRequest', entityId: id, metadata: { note } }), tx)
    return u
  })
  return r
}

/** Maintenance: expire overdue approvals and let their executions fail. */
export async function expireApprovals() {
  const overdue = await prisma.approvalRequest.findMany({ where: { status: 'PENDING', expiresAt: { lt: new Date() } }, take: 100 })
  for (const a of overdue) {
    const u = await prisma.approvalRequest.updateMany({ where: { id: a.id, status: 'PENDING' }, data: { status: 'EXPIRED', decidedAt: new Date() } })
    if (u.count === 1 && a.workflowExecutionId) {
      await enqueue({ tenantId: a.tenantId, type: 'workflow.advance', payload: { executionId: a.workflowExecutionId }, idempotencyKey: `wf-approval:${a.id}` })
    }
  }
}
