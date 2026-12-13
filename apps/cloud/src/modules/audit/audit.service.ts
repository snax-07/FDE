import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma, type DbOrTx, type Tx } from '../../infrastructure/database/client'
import type { TenantContext } from '../../domain/policies/tenant-context'
import logger from '../../config/logger'

export type AuditEntry = {
  tenantId?: string | null
  actorId?: string | null
  actorType?: 'user' | 'api_key' | 'system' | 'connector' | 'anonymous'
  apiKeyId?: string | null
  action: string
  outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED'
  entityType?: string
  entityId?: string
  metadata?: Record<string, unknown>
  ip?: string | null
  userAgent?: string | null
  requestId?: string | null
}

const SENSITIVE_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|cookie|signature|ciphertext|hash|value/i

/** Defence in depth: strip anything that looks like a credential before persisting. */
export function sanitizeMetadata(input: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]'
  if (Array.isArray(input)) return input.slice(0, 50).map((v) => sanitizeMetadata(v, depth + 1))
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      // A key whose value is undefined is dropped by JSON.stringify on the way
      // into JSONB, but canonical() hashes it as null — so leaving it in makes
      // the stored row disagree with its own hash and breaks the chain for
      // good. Callers pass optional ids as undefined all the time, so drop the
      // key here rather than at every call site.
      if (v === undefined) continue
      const value = SENSITIVE_KEY.test(k) ? '[REDACTED]' : sanitizeMetadata(v, depth + 1)
      if (value === undefined) continue
      out[k] = value
    }
    return out
  }
  if (typeof input === 'string' && input.length > 1000) return `${input.slice(0, 1000)}…`
  return input
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const keys = Object.keys(value as object).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`
}

export function computeAuditHash(prevHash: string | null, row: Record<string, unknown>): string {
  return createHash('sha256').update(`${prevHash ?? 'GENESIS'}|${canonical(row)}`).digest('hex')
}

async function appendInTx(tx: Tx, e: AuditEntry) {
  const chainKey = e.tenantId ? `tenant:${e.tenantId}` : 'platform'
  // Serialise appends per chain so seq/prevHash are consistent under concurrency.
  await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', chainKey)
  const last = await tx.auditLog.findFirst({ where: { chainKey }, orderBy: { seq: 'desc' }, select: { seq: true, hash: true } })
  const seq = (last?.seq ?? 0) + 1
  const createdAt = new Date()
  const body = {
    tenantId: e.tenantId ?? null,
    chainKey,
    seq,
    actorId: e.actorId ?? null,
    actorType: e.actorType ?? (e.actorId ? 'user' : 'anonymous'),
    apiKeyId: e.apiKeyId ?? null,
    action: e.action,
    outcome: e.outcome ?? 'SUCCESS',
    entityType: e.entityType ?? null,
    entityId: e.entityId ?? null,
    metadata: (sanitizeMetadata(e.metadata ?? null) ?? null) as Prisma.InputJsonValue | null,
    ip: e.ip ?? null,
    userAgent: e.userAgent?.slice(0, 300) ?? null,
    requestId: e.requestId ?? null,
    createdAt: createdAt.toISOString(),
  }
  const hash = computeAuditHash(last?.hash ?? null, body)
  await tx.auditLog.create({
    data: { ...body, metadata: body.metadata ?? undefined, createdAt, prevHash: last?.hash ?? null, hash },
  })
}

/**
 * Append an audit event. Pass `tx` to make the event atomic with the change it
 * describes; otherwise it is written in its own transaction. Failures to audit
 * a security event are logged loudly but do not crash unrelated requests when
 * written standalone.
 */
export async function audit(e: AuditEntry, tx?: DbOrTx): Promise<void> {
  if (tx && tx !== prisma) return appendInTx(tx as Tx, e)
  try {
    await prisma.$transaction((t) => appendInTx(t, e))
  } catch (err) {
    logger.error({ err, action: e.action }, 'AUDIT WRITE FAILED')
  }
}

/** Convenience: audit fields derived from a tenant context. */
export function fromCtx(ctx: TenantContext, action: string, extra: Omit<AuditEntry, 'action' | 'tenantId'> = {}): AuditEntry {
  return {
    tenantId: ctx.tenantId,
    actorId: ctx.actor.type === 'user' ? ctx.actor.userId : ctx.actor.type === 'api_key' ? ctx.actor.createdById : null,
    actorType: ctx.actor.type,
    apiKeyId: ctx.actor.type === 'api_key' ? ctx.actor.apiKeyId : null,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    requestId: ctx.requestId,
    action,
    ...extra,
  }
}

/** Recompute the tenant's hash chain. Returns the first broken sequence number, if any. */
export async function verifyAuditChain(tenantId: string): Promise<{ ok: boolean; checked: number; brokenAtSeq?: number }> {
  const chainKey = `tenant:${tenantId}`
  let prev: string | null = null
  let checked = 0
  let cursor = 0
  for (;;) {
    const rows = await prisma.auditLog.findMany({ where: { chainKey, seq: { gt: cursor } }, orderBy: { seq: 'asc' }, take: 500 })
    if (rows.length === 0) break
    for (const r of rows) {
      const body = {
        tenantId: r.tenantId, chainKey: r.chainKey, seq: r.seq, actorId: r.actorId, actorType: r.actorType,
        apiKeyId: r.apiKeyId, action: r.action, outcome: r.outcome, entityType: r.entityType, entityId: r.entityId,
        metadata: r.metadata ?? null, ip: r.ip, userAgent: r.userAgent, requestId: r.requestId, createdAt: r.createdAt.toISOString(),
      }
      if (r.prevHash !== prev || computeAuditHash(prev, body) !== r.hash || r.seq !== checked + 1) {
        return { ok: false, checked, brokenAtSeq: r.seq }
      }
      prev = r.hash
      checked++
      cursor = r.seq
    }
  }
  return { ok: true, checked }
}
