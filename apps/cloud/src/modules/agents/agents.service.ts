import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../../infrastructure/database/client'
import { conflict, notFound, unprocessable } from '../../domain/errors'
import { actorUserId, assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { pageArgs, pageMeta, sortBy, type Pagination } from '../../http/validation'
import { slugify } from '../tenants/tenants.service'

export const executionPolicySchema = z.object({
  maxConcurrentRuns: z.number().int().min(1).max(50).default(2),
  timeoutMs: z.number().int().min(1_000).max(600_000).default(120_000),
  maxInputChars: z.number().int().min(10).max(200_000).default(20_000),
  maxOutputTokens: z.number().int().min(16).max(32_000).default(1_024),
  maxRetries: z.number().int().min(0).max(5).default(2),
})
export type ExecutionPolicy = z.infer<typeof executionPolicySchema>
export const DEFAULT_POLICY: ExecutionPolicy = executionPolicySchema.parse({})

export function policyOf(agent: { executionPolicy: Prisma.JsonValue }): ExecutionPolicy {
  const r = executionPolicySchema.safeParse(agent.executionPolicy ?? {})
  return r.success ? r.data : DEFAULT_POLICY
}

const capability = z.string().trim().min(1).max(40).regex(/^[a-z0-9][a-z0-9._-]*$/, 'Capabilities are lowercase identifiers')

export const versionConfigSchema = z.object({
  instructions: z.string().trim().min(1).max(20_000),
  providerId: z.string().uuid().nullable().optional(),
  modelName: z.string().trim().min(1).max(120),
  temperature: z.number().min(0).max(2).default(0.2),
  changeNote: z.string().trim().max(200).optional(),
})

export const createAgentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  executionTarget: z.enum(['CLOUD', 'EDGE']).default('CLOUD'),
  connectorId: z.string().uuid().nullable().optional(),
  capabilities: z.array(capability).max(20).default([]),
  executionPolicy: executionPolicySchema.partial().optional(),
  config: versionConfigSchema,
})

export const updateAgentSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  executionTarget: z.enum(['CLOUD', 'EDGE']).optional(),
  connectorId: z.string().uuid().nullable().optional(),
  capabilities: z.array(capability).max(20).optional(),
  executionPolicy: executionPolicySchema.partial().optional(),
})

export const listAgentsQuery = z.object({ status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED']).optional() })

async function assertTargetValid(ctx: TenantContext, target: 'CLOUD' | 'EDGE', connectorId: string | null | undefined, providerId: string | null | undefined) {
  if (target === 'EDGE') {
    if (!connectorId) throw unprocessable('Edge agents must be assigned to a connector', 'CONNECTOR_REQUIRED')
    const c = await prisma.edgeConnector.findFirst({ where: { id: connectorId, tenantId: ctx.tenantId, status: { not: 'REVOKED' } } })
    if (!c) throw notFound('Connector')
  }
  if (providerId) {
    const p = await prisma.modelProvider.findFirst({ where: { id: providerId, tenantId: ctx.tenantId } })
    if (!p) throw notFound('Provider')
  }
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
}

/**
 * `tenantId_slug` and `agentId_version` are both decided by reading the current
 * maximum and adding to it, which two concurrent requests can do at the same
 * instant. The unique index is the real guard; this retries the handful of
 * times it can lose rather than surfacing a confusing 409 to the caller.
 */
async function withUniqueRetry<T>(attempts: number, fn: (attempt: number) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn(i)
    } catch (err) {
      if (!isUniqueViolation(err) || i >= attempts - 1) throw err
    }
  }
}

async function nextSlug(tenantId: string, name: string, salt: number): Promise<string> {
  const base = slugify(name) || 'agent'
  let slug = salt === 0 ? base : `${base}-${salt + 1}`
  for (let i = salt + 2; await prisma.agent.findUnique({ where: { tenantId_slug: { tenantId, slug } }, select: { id: true } }); i++) {
    slug = `${base}-${i}`
  }
  return slug
}

async function loadAgent(ctx: TenantContext, id: string) {
  const a = await prisma.agent.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!a) throw notFound('Agent')
  return a
}

export async function listAgents(ctx: TenantContext, p: Pagination, f: z.infer<typeof listAgentsQuery>) {
  const where: Prisma.AgentWhereInput = {
    tenantId: ctx.tenantId,
    ...(f.status ? { status: f.status } : { status: { not: 'ARCHIVED' } }),
    ...(p.q ? { OR: [{ name: { contains: p.q, mode: 'insensitive' } }, { slug: { contains: p.q, mode: 'insensitive' } }] } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.agent.findMany({
      where,
      orderBy: sortBy(p, ['name', 'createdAt', 'updatedAt', 'lastRunAt'] as const, 'updatedAt'),
      ...pageArgs(p),
      include: { connector: { select: { id: true, name: true, status: true } }, _count: { select: { runs: true } } },
    }),
    prisma.agent.count({ where }),
  ])
  return {
    data: rows.map((a) => ({
      id: a.id, name: a.name, slug: a.slug, description: a.description, status: a.status, executionTarget: a.executionTarget,
      connector: a.connector, capabilities: a.capabilities, publishedVersion: a.publishedVersion, lastRunAt: a.lastRunAt,
      runCount: a._count.runs, createdAt: a.createdAt, updatedAt: a.updatedAt,
    })),
    meta: pageMeta(p, total),
  }
}

/** Health is derived from real run outcomes and connector state, never stored as a guess. */
function deriveHealth(target: string, connectorStatus: string | null | undefined, stats: Record<string, number>) {
  if (target === 'EDGE' && connectorStatus !== 'ONLINE') return { state: 'AWAITING_CONNECTOR', reason: connectorStatus ? `Connector is ${connectorStatus.toLowerCase()}` : 'No connector assigned' }
  const done = (stats.SUCCEEDED ?? 0) + (stats.FAILED ?? 0) + (stats.TIMED_OUT ?? 0)
  if (done === 0) return { state: 'NO_DATA', reason: 'No finished runs in the last 7 days' }
  const failRate = ((stats.FAILED ?? 0) + (stats.TIMED_OUT ?? 0)) / done
  if (failRate >= 0.5) return { state: 'FAILING', reason: `${Math.round(failRate * 100)}% of recent runs failed` }
  if (failRate >= 0.1) return { state: 'DEGRADED', reason: `${Math.round(failRate * 100)}% of recent runs failed` }
  return { state: 'HEALTHY', reason: `${done} recent runs, ${Math.round((1 - failRate) * 100)}% succeeded` }
}

export async function getAgent(ctx: TenantContext, id: string) {
  const a = await prisma.agent.findFirst({
    where: { id, tenantId: ctx.tenantId },
    include: {
      connector: { select: { id: true, name: true, status: true, lastSeenAt: true } },
      versions: { orderBy: { version: 'desc' }, take: 1 },
    },
  })
  if (!a) throw notFound('Agent')
  const since = new Date(Date.now() - 7 * 86_400_000)
  const [published, grouped, latency] = await Promise.all([
    a.publishedVersion ? prisma.agentVersion.findUnique({ where: { agentId_version: { agentId: a.id, version: a.publishedVersion } }, include: { provider: { select: { id: true, name: true, type: true, status: true } } } }) : null,
    prisma.agentRun.groupBy({ by: ['status'], where: { agentId: a.id, createdAt: { gt: since } }, _count: true }),
    prisma.agentRun.aggregate({ where: { agentId: a.id, createdAt: { gt: since }, status: 'SUCCEEDED' }, _avg: { totalLatencyMs: true }, _sum: { promptTokens: true, completionTokens: true } }),
  ])
  const stats = Object.fromEntries(grouped.map((g) => [g.status, g._count]))
  return {
    id: a.id, name: a.name, slug: a.slug, description: a.description, status: a.status, executionTarget: a.executionTarget,
    connector: a.connector, capabilities: a.capabilities, executionPolicy: policyOf(a), publishedVersion: a.publishedVersion,
    latestVersion: a.versions[0]?.version ?? null, lastRunAt: a.lastRunAt, createdAt: a.createdAt, updatedAt: a.updatedAt, archivedAt: a.archivedAt,
    published: published
      ? { version: published.version, instructions: published.instructions, modelName: published.modelName, modelProvider: published.modelProvider, provider: published.provider, temperature: (published.modelConfig as { temperature?: number } | null)?.temperature ?? null, createdAt: published.createdAt }
      : null,
    stats: { last7d: stats, avgLatencyMs: latency._avg.totalLatencyMs ? Math.round(latency._avg.totalLatencyMs) : null, tokens: { prompt: latency._sum.promptTokens ?? 0, completion: latency._sum.completionTokens ?? 0 } },
    health: deriveHealth(a.executionTarget, a.connector?.status, stats),
  }
}

export async function createAgent(ctx: TenantContext, input: z.infer<typeof createAgentSchema>) {
  assertPermission(ctx, 'AGENT_CREATE')
  await assertTargetValid(ctx, input.executionTarget, input.connectorId, input.config.providerId)
  if (input.executionTarget === 'CLOUD' && !input.config.providerId) throw unprocessable('Cloud agents need a model provider', 'PROVIDER_REQUIRED')
  const provider = input.config.providerId ? await prisma.modelProvider.findFirst({ where: { id: input.config.providerId, tenantId: ctx.tenantId } }) : null
  return withUniqueRetry(5, async (attempt) => {
    const slug = await nextSlug(ctx.tenantId, input.name, attempt)
    return prisma.$transaction(async (tx) => {
    const agent = await tx.agent.create({
      data: {
        tenantId: ctx.tenantId, name: input.name, slug, description: input.description, status: 'DRAFT',
        executionTarget: input.executionTarget, connectorId: input.executionTarget === 'EDGE' ? input.connectorId : null,
        capabilities: input.capabilities, executionPolicy: executionPolicySchema.parse(input.executionPolicy ?? {}),
        createdById: actorUserId(ctx),
      },
    })
    await tx.agentVersion.create({
      data: {
        agentId: agent.id, version: 1, instructions: input.config.instructions, modelName: input.config.modelName,
        modelProvider: provider?.type ?? 'EDGE_LOCAL', providerId: provider?.id ?? null,
        modelConfig: { temperature: input.config.temperature }, changeNote: input.config.changeNote ?? 'Initial version', createdById: actorUserId(ctx),
      },
    })
    await audit(fromCtx(ctx, 'agent.created', { entityType: 'Agent', entityId: agent.id, metadata: { name: agent.name, target: agent.executionTarget } }), tx)
      return agent
    })
  })
}

export async function updateAgent(ctx: TenantContext, id: string, input: z.infer<typeof updateAgentSchema>) {
  assertPermission(ctx, 'AGENT_UPDATE')
  const a = await loadAgent(ctx, id)
  if (a.status === 'ARCHIVED') throw unprocessable('Archived agents cannot be modified', 'AGENT_ARCHIVED')
  const target = input.executionTarget ?? a.executionTarget
  const connectorId = input.connectorId !== undefined ? input.connectorId : a.connectorId
  await assertTargetValid(ctx, target, connectorId, null)
  // publishVersion() checks that a CLOUD agent's published version has a usable
  // provider and that an EDGE agent has a connector. Changing the target here
  // afterwards would walk straight past those checks and leave a published,
  // runnable agent that can only fail once a run reaches the executor.
  if (target !== a.executionTarget && a.publishedVersion !== null) {
    await assertPublishable(ctx, a.id, a.publishedVersion, target, connectorId)
  }
  return prisma.$transaction(async (tx) => {
    const u = await tx.agent.update({
      where: { id },
      data: {
        name: input.name, description: input.description, executionTarget: input.executionTarget,
        connectorId: target === 'EDGE' ? connectorId : null, capabilities: input.capabilities,
        executionPolicy: input.executionPolicy ? executionPolicySchema.parse({ ...policyOf(a), ...input.executionPolicy }) : undefined,
      },
    })
    await audit(fromCtx(ctx, 'agent.updated', { entityType: 'Agent', entityId: id, metadata: { fields: Object.keys(input) } }), tx)
    return u
  })
}

/** The conditions a version must meet to be runnable on a given target. */
async function assertPublishable(ctx: TenantContext, agentId: string, version: number, target: 'CLOUD' | 'EDGE', connectorId: string | null) {
  const v = await prisma.agentVersion.findUnique({ where: { agentId_version: { agentId, version } }, include: { provider: true } })
  if (!v) throw notFound('Agent version')
  if (target === 'CLOUD') {
    if (!v.provider) throw unprocessable('This version has no model provider', 'PROVIDER_REQUIRED')
    if (v.provider.tenantId !== ctx.tenantId) throw notFound('Provider')
    if (!v.provider.isEnabled) throw unprocessable('The selected provider is disabled', 'PROVIDER_DISABLED')
  } else if (!connectorId) {
    throw unprocessable('Assign a connector before publishing an edge agent', 'CONNECTOR_REQUIRED')
  }
  return v
}

export async function listVersions(ctx: TenantContext, id: string) {
  await loadAgent(ctx, id)
  const rows = await prisma.agentVersion.findMany({ where: { agentId: id }, orderBy: { version: 'desc' }, take: 100, include: { provider: { select: { id: true, name: true } } } })
  return rows.map((v) => ({ version: v.version, instructions: v.instructions, modelName: v.modelName, modelProvider: v.modelProvider, provider: v.provider, temperature: (v.modelConfig as { temperature?: number } | null)?.temperature ?? null, isPublished: v.isPublished, changeNote: v.changeNote, createdAt: v.createdAt }))
}

export async function createVersion(ctx: TenantContext, id: string, input: z.infer<typeof versionConfigSchema>) {
  assertPermission(ctx, 'AGENT_UPDATE')
  const a = await loadAgent(ctx, id)
  if (a.status === 'ARCHIVED') throw unprocessable('Archived agents cannot be modified', 'AGENT_ARCHIVED')
  if (a.executionTarget === 'CLOUD' && !input.providerId) throw unprocessable('Cloud agents need a model provider', 'PROVIDER_REQUIRED')
  await assertTargetValid(ctx, 'CLOUD', null, input.providerId)
  const provider = input.providerId ? await prisma.modelProvider.findFirst({ where: { id: input.providerId, tenantId: ctx.tenantId } }) : null
  return withUniqueRetry(5, async () =>
    prisma.$transaction(async (tx) => {
    const last = await tx.agentVersion.findFirst({ where: { agentId: id }, orderBy: { version: 'desc' }, select: { version: true } })
    const v = await tx.agentVersion.create({
      data: {
        agentId: id, version: (last?.version ?? 0) + 1, instructions: input.instructions, modelName: input.modelName,
        modelProvider: provider?.type ?? 'EDGE_LOCAL', providerId: provider?.id ?? null, modelConfig: { temperature: input.temperature },
        changeNote: input.changeNote, createdById: actorUserId(ctx),
      },
    })
    await audit(fromCtx(ctx, 'agent.version_created', { entityType: 'Agent', entityId: id, metadata: { version: v.version } }), tx)
      return { version: v.version, createdAt: v.createdAt }
    }),
  )
}

export async function publishVersion(ctx: TenantContext, id: string, version: number) {
  assertPermission(ctx, 'AGENT_PUBLISH')
  const a = await loadAgent(ctx, id)
  if (a.status === 'ARCHIVED') throw unprocessable('Archived agents cannot be published', 'AGENT_ARCHIVED')
  const v = await assertPublishable(ctx, id, version, a.executionTarget, a.connectorId)
  return prisma.$transaction(async (tx) => {
    await tx.agentVersion.updateMany({ where: { agentId: id }, data: { isPublished: false } })
    await tx.agentVersion.update({ where: { id: v.id }, data: { isPublished: true } })
    const u = await tx.agent.update({ where: { id }, data: { publishedVersion: version, status: a.status === 'DRAFT' ? 'ACTIVE' : a.status } })
    await audit(fromCtx(ctx, 'agent.published', { entityType: 'Agent', entityId: id, metadata: { version } }), tx)
    return u
  })
}

export async function setAgentStatus(ctx: TenantContext, id: string, action: 'pause' | 'resume' | 'archive') {
  assertPermission(ctx, action === 'archive' ? 'AGENT_DELETE' : 'AGENT_UPDATE')
  const a = await loadAgent(ctx, id)
  if (a.status === 'ARCHIVED') throw unprocessable('Agent is archived', 'AGENT_ARCHIVED')
  if (action === 'resume' && !a.publishedVersion) throw unprocessable('Publish a version before activating the agent', 'NOT_PUBLISHED')
  if (action === 'pause' && a.status !== 'ACTIVE') throw conflict('Only active agents can be paused')
  if (action === 'resume' && a.status !== 'PAUSED') throw conflict('Only paused agents can be resumed')
  const status = action === 'pause' ? 'PAUSED' : action === 'resume' ? 'ACTIVE' : 'ARCHIVED'
  return prisma.$transaction(async (tx) => {
    const u = await tx.agent.update({ where: { id }, data: { status, archivedAt: status === 'ARCHIVED' ? new Date() : undefined } })
    if (status === 'ARCHIVED') {
      // Runs queued while the agent was active would otherwise still execute
      // against an archived agent minutes later. Cancel them with the archive.
      await tx.agentRun.updateMany({
        where: { agentId: id, tenantId: ctx.tenantId, status: 'QUEUED' },
        data: { status: 'CANCELLED', cancelRequestedAt: new Date(), finishedAt: new Date(), error: 'Agent was archived', errorCode: 'AGENT_ARCHIVED' },
      })
      // Already executing: ask for cooperative cancellation; the executor and
      // the connector both poll this flag. Their queue jobs become no-ops once
      // the run is terminal, so they need no separate cleanup.
      await tx.agentRun.updateMany({ where: { agentId: id, tenantId: ctx.tenantId, status: 'RUNNING' }, data: { cancelRequestedAt: new Date() } })
    }
    await audit(fromCtx(ctx, `agent.${action === 'archive' ? 'archived' : action === 'pause' ? 'paused' : 'resumed'}`, { entityType: 'Agent', entityId: id }), tx)
    return u
  })
}
