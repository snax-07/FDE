import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { ModelProvider } from '@prisma/client'
import { prisma, type Tx } from '../../infrastructure/database/client'
import { decryptSecret, encryptSecret, maskSecret } from '../../infrastructure/crypto/secret-encryption'
import { conflict, notFound, unprocessable } from '../../domain/errors'
import { assertPermission, type TenantContext } from '../../domain/policies/tenant-context'
import { audit, fromCtx } from '../audit/audit.service'
import { createAdapter } from '../../infrastructure/providers/adapters'
import { assertSafeProviderUrl } from '../../infrastructure/providers/url-guard'
import { ProviderError, type ProviderConnection } from '../../infrastructure/providers/types'
import { metrics } from '../../infrastructure/observability/metrics'

const CIRCUIT_THRESHOLD = 3
const CIRCUIT_OPEN_MS = 60_000

// ------------------------------------------------------------------ secrets

const aad = (tenantId: string, secretId: string) => `${tenantId}:${secretId}`

export async function createSecretTx(tx: Tx, tenantId: string, name: string, value: string, description?: string) {
  const id = randomUUID()
  const { ciphertext, keyVersion } = encryptSecret(value, aad(tenantId, id))
  return tx.secret.create({ data: { id, tenantId, name, description, ciphertext, encryptionKeyVersion: keyVersion } })
}

async function rotateSecretTx(tx: Tx, tenantId: string, secretId: string, value: string) {
  const { ciphertext, keyVersion } = encryptSecret(value, aad(tenantId, secretId))
  return tx.secret.update({ where: { id: secretId }, data: { ciphertext, encryptionKeyVersion: keyVersion, rotatedAt: new Date(), status: 'ACTIVE' } })
}

export async function readSecretValue(tenantId: string, secretId: string): Promise<string> {
  const s = await prisma.secret.findFirst({ where: { id: secretId, tenantId, status: 'ACTIVE' } })
  if (!s) throw notFound('Secret')
  return decryptSecret(s.ciphertext, aad(tenantId, s.id))
}

export async function listSecrets(ctx: TenantContext) {
  assertPermission(ctx, 'SECRET_METADATA_READ')
  return prisma.secret.findMany({
    where: { tenantId: ctx.tenantId, status: { not: 'REVOKED' } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, description: true, status: true, encryptionKeyVersion: true, createdAt: true, rotatedAt: true, _count: { select: { modelProviders: true } } },
  })
}

// ---------------------------------------------------------------- providers

export const providerTypes = ['OPENAI', 'ANTHROPIC', 'AZURE_OPENAI', 'OPENAI_COMPATIBLE', 'OLLAMA'] as const
const needsKey = new Set(['OPENAI', 'ANTHROPIC', 'AZURE_OPENAI'])
const needsUrl = new Set(['AZURE_OPENAI', 'OPENAI_COMPATIBLE', 'OLLAMA'])

const modelName = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._:/@-]+$/, 'Invalid model name')

export const createProviderSchema = z.object({
  name: z.string().trim().min(2).max(60),
  type: z.enum(providerTypes),
  baseUrl: z.string().trim().url().max(500).optional(),
  apiKey: z.string().min(1).max(500).optional(),
  defaultModel: modelName,
  models: z.array(modelName).max(50).default([]),
  timeoutMs: z.number().int().min(1_000).max(300_000).default(60_000),
  isDefault: z.boolean().default(false),
  isEnabled: z.boolean().default(true),
})

export const updateProviderSchema = createProviderSchema.omit({ type: true }).partial().extend({ baseUrl: z.string().trim().url().max(500).nullable().optional() })

export function serializeProvider(p: ModelProvider & { secret?: { rotatedAt: Date | null; createdAt: Date } | null }, keyPreview?: string | null) {
  return {
    id: p.id, name: p.name, type: p.type, baseUrl: p.baseUrl, defaultModel: p.defaultModel, models: p.models,
    isEnabled: p.isEnabled, isDefault: p.isDefault, status: p.status, timeoutMs: p.timeoutMs,
    lastCheckedAt: p.lastCheckedAt, lastError: p.lastError, circuitOpenUntil: p.circuitOpenUntil,
    hasCredential: Boolean(p.secretId), credentialPreview: keyPreview ?? null,
    credentialRotatedAt: p.secret?.rotatedAt ?? p.secret?.createdAt ?? null,
    createdAt: p.createdAt, updatedAt: p.updatedAt,
  }
}

/**
 * Last-4 preview of a stored credential. SECRET_VALUE_REVEAL is withheld from
 * every role including OWNER, so this must not hand the tail of a live API key
 * to anyone who merely holds PROVIDER_READ — it is limited to the role that can
 * already rotate the credential, and the decryption is skipped entirely for
 * everyone else rather than being done and thrown away.
 */
async function preview(ctx: TenantContext, p: ModelProvider) {
  if (!p.secretId || !ctx.permissions.has('PROVIDER_MANAGE')) return null
  try {
    return maskSecret(await readSecretValue(p.tenantId, p.secretId))
  } catch {
    return '••••'
  }
}

export async function listProviders(ctx: TenantContext) {
  assertPermission(ctx, 'PROVIDER_READ')
  const rows = await prisma.modelProvider.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { createdAt: 'asc' }, include: { secret: { select: { rotatedAt: true, createdAt: true } } } })
  return Promise.all(rows.map(async (p) => serializeProvider(p, await preview(ctx, p))))
}

export async function getProvider(ctx: TenantContext, id: string) {
  const p = await prisma.modelProvider.findFirst({ where: { id, tenantId: ctx.tenantId }, include: { secret: { select: { rotatedAt: true, createdAt: true } } } })
  if (!p) throw notFound('Provider')
  return p
}

export async function createProvider(ctx: TenantContext, input: z.infer<typeof createProviderSchema>) {
  assertPermission(ctx, 'PROVIDER_MANAGE')
  if (needsKey.has(input.type) && !input.apiKey) throw unprocessable('An API key is required for this provider type', 'MISSING_CREDENTIAL')
  if (needsUrl.has(input.type) && !input.baseUrl) throw unprocessable('A base URL is required for this provider type', 'MISSING_BASE_URL')
  if (input.baseUrl) await assertSafeProviderUrl(input.baseUrl)
  const exists = await prisma.modelProvider.findUnique({ where: { tenantId_name: { tenantId: ctx.tenantId, name: input.name } }, select: { id: true } })
  if (exists) throw conflict('A provider with that name already exists')
  const models = [...new Set([input.defaultModel, ...input.models])]

  const created = await prisma.$transaction(async (tx) => {
    const secret = input.apiKey ? await createSecretTx(tx, ctx.tenantId, `provider:${input.name}:${randomUUID().slice(0, 8)}`, input.apiKey, `Credential for model provider ${input.name}`) : null
    if (input.isDefault) await tx.modelProvider.updateMany({ where: { tenantId: ctx.tenantId }, data: { isDefault: false } })
    const p = await tx.modelProvider.create({
      data: {
        tenantId: ctx.tenantId, name: input.name, type: input.type, baseUrl: input.baseUrl ?? null, secretId: secret?.id ?? null,
        defaultModel: input.defaultModel, models, timeoutMs: input.timeoutMs, isDefault: input.isDefault, isEnabled: input.isEnabled,
      },
    })
    await audit(fromCtx(ctx, 'provider.created', { entityType: 'ModelProvider', entityId: p.id, metadata: { name: p.name, type: p.type, credentialStored: Boolean(secret) } }), tx)
    return p
  })
  return serializeProvider(created, input.apiKey ? maskSecret(input.apiKey) : null)
}

export async function updateProvider(ctx: TenantContext, id: string, input: z.infer<typeof updateProviderSchema>) {
  assertPermission(ctx, 'PROVIDER_MANAGE')
  const p = await getProvider(ctx, id)
  if (input.baseUrl) await assertSafeProviderUrl(input.baseUrl)
  if (input.baseUrl === null && needsUrl.has(p.type)) throw unprocessable('A base URL is required for this provider type', 'MISSING_BASE_URL')
  const updated = await prisma.$transaction(async (tx) => {
    let secretId = p.secretId
    if (input.apiKey) {
      if (secretId) await rotateSecretTx(tx, ctx.tenantId, secretId, input.apiKey)
      else secretId = (await createSecretTx(tx, ctx.tenantId, `provider:${p.name}:${randomUUID().slice(0, 8)}`, input.apiKey)).id
    }
    if (input.isDefault) await tx.modelProvider.updateMany({ where: { tenantId: ctx.tenantId, id: { not: id } }, data: { isDefault: false } })
    const defaultModel = input.defaultModel ?? p.defaultModel
    const u = await tx.modelProvider.update({
      where: { id },
      data: {
        name: input.name, baseUrl: input.baseUrl, secretId, defaultModel,
        // Changing only the default model must not leave it missing from the list.
        models: input.models ? [...new Set([defaultModel, ...input.models])] : [...new Set([defaultModel, ...p.models])],
        timeoutMs: input.timeoutMs, isDefault: input.isDefault, isEnabled: input.isEnabled,
        // Any credential/URL change invalidates the previous health verdict.
        ...(input.apiKey || input.baseUrl !== undefined ? { status: 'UNVERIFIED', lastError: null, consecutiveFailures: 0, circuitOpenUntil: null } : {}),
      },
      include: { secret: { select: { rotatedAt: true, createdAt: true } } },
    })
    await audit(fromCtx(ctx, input.apiKey ? 'provider.credential_rotated' : 'provider.updated', { entityType: 'ModelProvider', entityId: id, metadata: { fields: Object.keys(input).filter((k) => k !== 'apiKey') } }), tx)
    return u
  })
  return serializeProvider(updated, await preview(ctx, updated))
}

export async function deleteProvider(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'PROVIDER_MANAGE')
  const p = await getProvider(ctx, id)
  const inUse = await prisma.agent.count({ where: { tenantId: ctx.tenantId, archivedAt: null, versions: { some: { providerId: id, isPublished: true } } } })
  if (inUse > 0) throw conflict(`Provider is used by ${inUse} published agent(s); switch them first`, 'PROVIDER_IN_USE')
  await prisma.$transaction(async (tx) => {
    await tx.modelProvider.delete({ where: { id } })
    if (p.secretId) await tx.secret.update({ where: { id: p.secretId }, data: { status: 'REVOKED', revokedAt: new Date(), ciphertext: 'revoked' } })
    await audit(fromCtx(ctx, 'provider.deleted', { entityType: 'ModelProvider', entityId: id, metadata: { name: p.name } }), tx)
  })
}

export async function connectionFor(p: ModelProvider): Promise<ProviderConnection> {
  return { type: p.type, baseUrl: p.baseUrl, apiKey: p.secretId ? await readSecretValue(p.tenantId, p.secretId) : null }
}

/** Live connectivity/credential check against the provider API. */
export async function testProvider(ctx: TenantContext, id: string) {
  assertPermission(ctx, 'PROVIDER_MANAGE')
  const p = await getProvider(ctx, id)
  const started = performance.now()
  try {
    const { models } = await createAdapter(await connectionFor(p)).check(Math.min(p.timeoutMs, 15_000))
    await prisma.modelProvider.update({ where: { id }, data: { status: 'HEALTHY', lastCheckedAt: new Date(), lastError: null, consecutiveFailures: 0, circuitOpenUntil: null } })
    await audit(fromCtx(ctx, 'provider.tested', { entityType: 'ModelProvider', entityId: id, metadata: { ok: true } }))
    return { ok: true, latencyMs: Math.round(performance.now() - started), models: models.slice(0, 50) }
  } catch (err) {
    const message = err instanceof ProviderError || (err as { code?: string }).code ? (err as Error).message : 'Provider check failed'
    await prisma.modelProvider.update({ where: { id }, data: { status: 'FAILING', lastCheckedAt: new Date(), lastError: message } })
    await audit(fromCtx(ctx, 'provider.tested', { entityType: 'ModelProvider', entityId: id, outcome: 'FAILURE', metadata: { ok: false } }))
    return { ok: false, latencyMs: Math.round(performance.now() - started), error: message }
  }
}

// ---------------------------------------------------------- circuit breaker

export function circuitOpen(p: Pick<ModelProvider, 'circuitOpenUntil'>): boolean {
  return Boolean(p.circuitOpenUntil && p.circuitOpenUntil > new Date())
}

export async function recordProviderOutcome(providerId: string, ok: boolean, error?: string) {
  metrics.inc('provider_calls_total', { outcome: ok ? 'success' : 'failure' })
  if (ok) {
    await prisma.modelProvider.update({ where: { id: providerId }, data: { status: 'HEALTHY', consecutiveFailures: 0, circuitOpenUntil: null, lastError: null } })
    return
  }
  const p = await prisma.modelProvider.update({ where: { id: providerId }, data: { consecutiveFailures: { increment: 1 }, lastError: error?.slice(0, 500), status: 'FAILING' } })
  if (p.consecutiveFailures >= CIRCUIT_THRESHOLD) {
    await prisma.modelProvider.update({ where: { id: providerId }, data: { circuitOpenUntil: new Date(Date.now() + CIRCUIT_OPEN_MS) } })
  }
}
