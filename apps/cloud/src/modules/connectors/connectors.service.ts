import { z } from 'zod'
import { Prisma, type EdgeConnector } from '@prisma/client'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { generateToken, sha256 } from '../../infrastructure/crypto/tokens'
import { keyFingerprint, parseEd25519PublicKey, publicKeyToPem } from '../../infrastructure/crypto/connector-signature'
import { badRequest, conflict, notFound, unauthorized, unprocessable } from '../../domain/errors'
import { actorUserId, assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { pageArgs, pageMeta, type Pagination } from '../../http/validation'
import { getSetting } from '../tenants/tenants.service'
import { appendRunLog, finalizeRun, serializeRun } from '../runs/runs.service'
import { policyOf } from '../agents/agents.service'

export const ENROLLMENT_PREFIX = 'fo_enroll_'

export function serializeConnector(c: EdgeConnector) {
  return {
    id: c.id, name: c.name, description: c.description, status: c.status, version: c.version, hostname: c.hostname, os: c.os, arch: c.arch,
    capabilities: c.capabilities, keyFingerprint: c.keyFingerprint, registeredAt: c.registeredAt, enrollmentExpiresAt: c.registeredAt ? null : c.enrollmentExpiresAt,
    enrollmentPending: !c.registeredAt && c.status === 'PENDING', configVersion: c.configVersion, config: c.config, lastSeenAt: c.lastSeenAt, lastIp: c.lastIp,
    createdAt: c.createdAt, updatedAt: c.updatedAt, revokedAt: c.revokedAt,
  }
}

// ------------------------------------------------------- management (users)

export const createConnectorSchema = z.object({ name: z.string().trim().min(2).max(60), description: z.string().trim().max(300).optional() })
export const updateConnectorSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  config: z.record(z.string(), z.unknown()).refine((c) => JSON.stringify(c).length <= 20_000, 'Config is too large').optional(),
})

async function load(ctx: TenantContext, id: string) {
  const c = await prisma.edgeConnector.findFirst({ where: { id, tenantId: ctx.tenantId } })
  if (!c) throw notFound('Connector')
  return c
}

export async function listConnectors(ctx: TenantContext, p: Pagination) {
  const where = { tenantId: ctx.tenantId, ...(p.q ? { name: { contains: p.q, mode: 'insensitive' as const } } : {}) }
  const [rows, total] = await Promise.all([
    prisma.edgeConnector.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(p), include: { _count: { select: { agents: { where: { archivedAt: null } } } } } }),
    prisma.edgeConnector.count({ where }),
  ])
  return { data: rows.map((c) => ({ ...serializeConnector(c), agentCount: c._count.agents })), meta: pageMeta(p, total) }
}

export async function getConnector(ctx: TenantContext, id: string) {
  const c = await load(ctx, id)
  const [heartbeats, agents, runs] = await Promise.all([
    prisma.connectorHeartbeat.findMany({ where: { connectorId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.agent.findMany({ where: { connectorId: id, tenantId: ctx.tenantId, archivedAt: null }, select: { id: true, name: true, status: true } }),
    prisma.agentRun.groupBy({ by: ['status'], where: { connectorId: id, tenantId: ctx.tenantId }, _count: true }),
  ])
  return { ...serializeConnector(c), heartbeats, agents, runCounts: Object.fromEntries(runs.map((r) => [r.status, r._count])) }
}

function newEnrollment() {
  const token = `${ENROLLMENT_PREFIX}${generateToken(32)}`
  return { token, hash: sha256(token), expiresAt: new Date(Date.now() + ENV.CONNECTOR_ENROLLMENT_TTL_HOURS * 3_600_000) }
}

export async function createConnector(ctx: TenantContext, input: z.infer<typeof createConnectorSchema>) {
  assertPermission(ctx, 'CONNECTOR_CREATE')
  const count = await prisma.edgeConnector.count({ where: { tenantId: ctx.tenantId, status: { not: 'REVOKED' } } })
  if (count >= 100) throw unprocessable('Connector limit reached for this tenant', 'CONNECTOR_QUOTA')
  const e = newEnrollment()
  const c = await prisma.$transaction(async (tx) => {
    const created = await tx.edgeConnector.create({
      data: { tenantId: ctx.tenantId, name: input.name, description: input.description, enrollmentTokenHash: e.hash, enrollmentExpiresAt: e.expiresAt, createdById: actorUserId(ctx) },
    })
    await audit(fromCtx(ctx, 'connector.created', { entityType: 'EdgeConnector', entityId: created.id, metadata: { name: created.name } }), tx)
    return created
  })
  // The enrollment token is returned exactly once and never stored in plaintext.
  return { connector: serializeConnector(c), enrollmentToken: e.token, enrollmentExpiresAt: e.expiresAt }
}

export async function regenerateEnrollment(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'CONNECTOR_UPDATE')
  const c = await load(ctx, id)
  if (c.registeredAt || c.status !== 'PENDING') throw conflict('Connector is already registered; create a new connector to enroll another device', 'ALREADY_REGISTERED')
  const e = newEnrollment()
  await prisma.$transaction(async (tx) => {
    await tx.edgeConnector.update({ where: { id }, data: { enrollmentTokenHash: e.hash, enrollmentExpiresAt: e.expiresAt } })
    await audit(fromCtx(ctx, 'connector.enrollment_regenerated', { entityType: 'EdgeConnector', entityId: id }), tx)
  })
  return { enrollmentToken: e.token, enrollmentExpiresAt: e.expiresAt }
}

export async function updateConnector(ctx: TenantContext, id: string, input: z.infer<typeof updateConnectorSchema>) {
  assertPermission(ctx, 'CONNECTOR_UPDATE')
  const c = await load(ctx, id)
  if (c.status === 'REVOKED') throw unprocessable('Revoked connectors cannot be modified')
  return prisma.$transaction(async (tx) => {
    const u = await tx.edgeConnector.update({
      where: { id },
      data: { name: input.name, description: input.description, ...(input.config ? { config: input.config as Prisma.InputJsonValue, configVersion: { increment: 1 } } : {}) },
    })
    await audit(fromCtx(ctx, 'connector.updated', { entityType: 'EdgeConnector', entityId: id, metadata: { fields: Object.keys(input), configVersion: u.configVersion } }), tx)
    return serializeConnector(u)
  })
}

export async function revokeConnector(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'CONNECTOR_REVOKE')
  const c = await load(ctx, id)
  if (c.status === 'REVOKED') throw conflict('Connector already revoked')
  const affected = await prisma.agentRun.findMany({ where: { connectorId: id, status: { in: ['QUEUED', 'RUNNING'] } }, select: { id: true } })
  await prisma.$transaction(async (tx) => {
    await tx.edgeConnector.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date(), enrollmentTokenHash: null } })
    await audit(fromCtx(ctx, 'connector.revoked', { entityType: 'EdgeConnector', entityId: id, metadata: { affectedRuns: affected.length } }), tx)
  })
  for (const r of affected) await finalizeRun(r.id, { status: 'FAILED', error: 'Connector was revoked', errorCode: 'CONNECTOR_REVOKED' })
  return serializeConnector(await load(ctx, id))
}

// ------------------------------------------------------- machine API (edge)

export const registerSchema = z.object({
  enrollmentToken: z.string().startsWith(ENROLLMENT_PREFIX).max(128),
  publicKey: z.string().min(40).max(2000),
  hostname: z.string().trim().max(255).optional(),
  version: z.string().trim().max(50).optional(),
  os: z.string().trim().max(50).optional(),
  arch: z.string().trim().max(30).optional(),
  capabilities: z.array(z.string().trim().max(40)).max(30).default([]),
})

export async function registerConnector(input: z.infer<typeof registerSchema>, ip: string, requestId: string) {
  const c = await prisma.edgeConnector.findUnique({ where: { enrollmentTokenHash: sha256(input.enrollmentToken) } })
  if (!c || c.status !== 'PENDING' || c.registeredAt || !c.enrollmentExpiresAt || c.enrollmentExpiresAt <= new Date()) {
    await audit({ tenantId: c?.tenantId ?? null, action: 'connector.registration_rejected', outcome: 'DENIED', actorType: 'connector', ip, requestId, entityType: 'EdgeConnector', entityId: c?.id, metadata: { reason: !c ? 'unknown_token' : 'expired_or_used' } })
    throw unauthorized('Enrollment token is invalid, expired or already used')
  }
  let pem: string
  let fingerprint: string
  try {
    const key = parseEd25519PublicKey(input.publicKey)
    pem = publicKeyToPem(key)
    fingerprint = keyFingerprint(key)
  } catch (err) {
    throw badRequest((err as Error).message)
  }
  try {
    // Single-use: the conditional update consumes the token atomically.
    const r = await prisma.edgeConnector.updateMany({
      where: { id: c.id, enrollmentTokenHash: c.enrollmentTokenHash, registeredAt: null, status: 'PENDING' },
      data: {
        enrollmentTokenHash: null, enrollmentExpiresAt: null, publicKey: pem, keyFingerprint: fingerprint, registeredAt: new Date(), status: 'OFFLINE',
        hostname: input.hostname, version: input.version, os: input.os, arch: input.arch, capabilities: input.capabilities, lastIp: ip,
      },
    })
    if (r.count !== 1) throw unauthorized('Enrollment token is invalid, expired or already used')
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw conflict('This public key is already registered to another connector', 'KEY_REUSED')
    throw err
  }
  await audit({ tenantId: c.tenantId, action: 'connector.registered', actorType: 'connector', ip, requestId, entityType: 'EdgeConnector', entityId: c.id, metadata: { fingerprint, hostname: input.hostname, version: input.version } })
  return {
    connectorId: c.id,
    tenantId: c.tenantId,
    keyFingerprint: fingerprint,
    heartbeatIntervalSec: await getSetting(c.tenantId, 'connectors.heartbeatIntervalSec'),
    signatureVersion: 'FORGEOPS-CONNECTOR-V1',
    configVersion: c.configVersion,
  }
}

export const heartbeatSchema = z.object({
  status: z.enum(['ok', 'degraded', 'draining']).default('ok'),
  version: z.string().max(50).optional(),
  activeRuns: z.number().int().min(0).max(10_000).optional(),
  cpuPercent: z.number().min(0).max(100).optional(),
  memoryMb: z.number().int().min(0).max(10_000_000).optional(),
  latencyMs: z.number().int().min(0).max(600_000).optional(),
})

export async function recordHeartbeat(c: EdgeConnector, input: z.infer<typeof heartbeatSchema>, ip: string) {
  const wasOffline = c.status !== 'ONLINE'
  await prisma.$transaction([
    prisma.edgeConnector.update({ where: { id: c.id }, data: { status: 'ONLINE', lastSeenAt: new Date(), lastIp: ip, version: input.version ?? c.version } }),
    prisma.connectorHeartbeat.create({ data: { connectorId: c.id, latencyMs: input.latencyMs, cpuPercent: input.cpuPercent, memoryMb: input.memoryMb, activeRuns: input.activeRuns, status: input.status } }),
  ])
  if (wasOffline) await audit({ tenantId: c.tenantId, action: 'connector.online', actorType: 'connector', ip, entityType: 'EdgeConnector', entityId: c.id })
  const pendingRuns = await prisma.agentRun.count({ where: { connectorId: c.id, status: 'QUEUED', cancelRequestedAt: null } })
  return {
    serverTime: new Date().toISOString(),
    configVersion: c.configVersion,
    heartbeatIntervalSec: await getSetting(c.tenantId, 'connectors.heartbeatIntervalSec'),
    pendingRuns,
  }
}

export async function connectorConfig(c: EdgeConnector) {
  const agents = await prisma.agent.findMany({
    where: { tenantId: c.tenantId, connectorId: c.id, executionTarget: 'EDGE', status: 'ACTIVE', publishedVersion: { not: null } },
    include: { versions: { where: { isPublished: true }, take: 1 } },
  })
  return {
    configVersion: c.configVersion,
    config: c.config ?? {},
    agents: agents.map((a) => ({
      id: a.id, name: a.name, slug: a.slug, capabilities: a.capabilities, executionPolicy: policyOf(a),
      version: a.versions[0] ? { version: a.versions[0].version, instructions: a.versions[0].instructions, modelName: a.versions[0].modelName, modelConfig: a.versions[0].modelConfig } : null,
    })),
  }
}

export async function claimRuns(c: EdgeConnector, max: number) {
  const leaseMs = ENV.CONNECTOR_RUN_LEASE_SECONDS * 1000
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "AgentRun" r SET status = 'RUNNING', "claimedAt" = now(), "startedAt" = COALESCE(r."startedAt", now()),
      "leaseExpiresAt" = now() + (${leaseMs} || ' milliseconds')::interval, attempt = r.attempt + 1, "updatedAt" = now()
    WHERE r.id IN (
      SELECT q.id FROM "AgentRun" q
      WHERE q."connectorId" = ${c.id} AND q."tenantId" = ${c.tenantId} AND q."executionTarget" = 'EDGE'
        AND q.status = 'QUEUED' AND q."cancelRequestedAt" IS NULL
        -- Only runs whose agent is still active: pausing or archiving an agent
        -- must stop work that was already queued, not just new runs.
        AND EXISTS (SELECT 1 FROM "Agent" a WHERE a.id = q."agentId" AND a.status = 'ACTIVE')
      ORDER BY q."createdAt" FOR UPDATE SKIP LOCKED LIMIT ${max}
    ) RETURNING r.id`
  if (!ids.length) return []
  const runs = await prisma.agentRun.findMany({ where: { id: { in: ids.map((r) => r.id) } }, include: { agent: true } })
  const out = []
  for (const r of runs) {
    const v = await prisma.agentVersion.findUnique({ where: { agentId_version: { agentId: r.agentId, version: r.agentVersion ?? 0 } } })
    await appendRunLog(r, 'INFO', `Claimed by connector "${c.name}" (attempt ${r.attempt})`)
    out.push({
      runId: r.id, agentId: r.agentId, agentVersion: r.agentVersion, input: r.input, attempt: r.attempt, leaseExpiresAt: r.leaseExpiresAt,
      model: r.model, instructions: v?.instructions ?? null, modelConfig: v?.modelConfig ?? null, executionPolicy: policyOf(r.agent),
    })
  }
  return out
}

async function ownedRun(c: EdgeConnector, runId: string) {
  const r = await prisma.agentRun.findFirst({ where: { id: runId, tenantId: c.tenantId, connectorId: c.id, executionTarget: 'EDGE' } })
  if (!r) throw notFound('Run')
  return r
}

export async function extendLease(c: EdgeConnector, runId: string) {
  const r = await ownedRun(c, runId)
  if (r.status !== 'RUNNING') return { status: r.status, cancelRequested: Boolean(r.cancelRequestedAt), leaseExpiresAt: null }
  const leaseExpiresAt = new Date(Date.now() + ENV.CONNECTOR_RUN_LEASE_SECONDS * 1000)
  await prisma.agentRun.updateMany({ where: { id: r.id, status: 'RUNNING' }, data: { leaseExpiresAt } })
  return { status: r.status, cancelRequested: Boolean(r.cancelRequestedAt), leaseExpiresAt }
}

export const runLogsSchema = z.object({
  entries: z.array(z.object({ level: z.enum(['DEBUG', 'INFO', 'WARN', 'ERROR']).default('INFO'), message: z.string().min(1).max(4000), data: z.record(z.string(), z.unknown()).optional() })).min(1).max(100),
})

export async function appendConnectorLogs(c: EdgeConnector, runId: string, input: z.infer<typeof runLogsSchema>) {
  const r = await ownedRun(c, runId)
  if (r.status !== 'RUNNING') throw conflict('Run is not running', 'RUN_NOT_RUNNING')
  for (const e of input.entries) await appendRunLog(r, e.level, e.message, e.data, `connector:${c.name}`)
  return { accepted: input.entries.length }
}

export const completeRunSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('SUCCEEDED'), output: z.object({ text: z.string().max(500_000) }).passthrough(), usage: z.object({ promptTokens: z.number().int().min(0), completionTokens: z.number().int().min(0) }).optional(), llmLatencyMs: z.number().int().min(0).optional() }),
  z.object({ status: z.enum(['FAILED', 'TIMED_OUT', 'CANCELLED']), error: z.string().min(1).max(2000), errorCode: z.string().max(60).default('EDGE_ERROR') }),
])

export async function completeRun(c: EdgeConnector, runId: string, input: z.infer<typeof completeRunSchema>) {
  const r = await ownedRun(c, runId)
  if (r.status !== 'RUNNING') {
    // Replayed or late completion for a run that is no longer ours to finish.
    await audit({ tenantId: c.tenantId, action: 'connector.run_report_rejected', outcome: 'DENIED', actorType: 'connector', entityType: 'AgentRun', entityId: r.id, metadata: { connectorId: c.id, runStatus: r.status } })
    throw conflict(`Run is ${r.status.toLowerCase()}, not running`, 'RUN_NOT_RUNNING')
  }
  const ok = await finalizeRun(
    r.id,
    input.status === 'SUCCEEDED'
      ? { status: 'SUCCEEDED', output: input.output as Prisma.InputJsonValue, promptTokens: input.usage?.promptTokens, completionTokens: input.usage?.completionTokens, llmLatencyMs: input.llmLatencyMs }
      : { status: input.status, error: input.error, errorCode: input.errorCode },
    { connectorId: c.id, status: 'RUNNING' },
  )
  if (!ok) throw conflict('Run state changed concurrently', 'RUN_NOT_RUNNING')
  await appendRunLog(r, input.status === 'SUCCEEDED' ? 'INFO' : 'ERROR', `Connector reported ${input.status}`, undefined, `connector:${c.name}`)
  const updated = await prisma.agentRun.findUniqueOrThrow({ where: { id: r.id } })
  return serializeRun(updated)
}

export const rotateKeySchema = z.object({ newPublicKey: z.string().min(40).max(2000) })

export async function rotateKey(c: EdgeConnector, input: z.infer<typeof rotateKeySchema>, ip: string) {
  let pem: string
  let fingerprint: string
  try {
    const key = parseEd25519PublicKey(input.newPublicKey)
    pem = publicKeyToPem(key)
    fingerprint = keyFingerprint(key)
  } catch (err) {
    throw badRequest((err as Error).message)
  }
  if (fingerprint === c.keyFingerprint) throw badRequest('New key must differ from the current key')
  try {
    await prisma.edgeConnector.update({ where: { id: c.id }, data: { publicKey: pem, keyFingerprint: fingerprint } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw conflict('This public key is already registered', 'KEY_REUSED')
    throw err
  }
  await audit({ tenantId: c.tenantId, action: 'connector.key_rotated', actorType: 'connector', ip, entityType: 'EdgeConnector', entityId: c.id, metadata: { previous: c.keyFingerprint, next: fingerprint } })
  return { keyFingerprint: fingerprint }
}

// ------------------------------------------------------------- maintenance

export async function connectorMaintenance() {
  const cutoff = new Date(Date.now() - ENV.CONNECTOR_OFFLINE_AFTER_SECONDS * 1000)
  const stale = await prisma.edgeConnector.findMany({ where: { status: 'ONLINE', lastSeenAt: { lt: cutoff } }, select: { id: true, tenantId: true } })
  for (const s of stale) {
    const r = await prisma.edgeConnector.updateMany({ where: { id: s.id, status: 'ONLINE', lastSeenAt: { lt: cutoff } }, data: { status: 'OFFLINE' } })
    if (r.count) await audit({ tenantId: s.tenantId, action: 'connector.offline', actorType: 'system', entityType: 'EdgeConnector', entityId: s.id })
  }
  // Expired edge leases: the connector stopped renewing (crash / network loss). Requeue or give up.
  const expired = await prisma.agentRun.findMany({ where: { executionTarget: 'EDGE', status: 'RUNNING', leaseExpiresAt: { lt: new Date() } }, include: { agent: true }, take: 100 })
  for (const r of expired) {
    const policy = policyOf(r.agent)
    if (r.attempt > policy.maxRetries) {
      await appendRunLog(r, 'ERROR', 'Connector lease expired and retry budget is exhausted')
      await finalizeRun(r.id, { status: 'TIMED_OUT', error: 'Connector stopped reporting before the run finished', errorCode: 'LEASE_EXPIRED' })
    } else {
      const u = await prisma.agentRun.updateMany({ where: { id: r.id, status: 'RUNNING', leaseExpiresAt: { lt: new Date() } }, data: { status: 'QUEUED', claimedAt: null, leaseExpiresAt: null } })
      if (u.count) await appendRunLog(r, 'WARN', 'Connector lease expired; run re-queued')
    }
  }
  await prisma.connectorNonce.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await prisma.connectorHeartbeat.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } })
}
