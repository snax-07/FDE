import { describe, expect, it } from 'vitest'
import { generateKeyPairSync, sign } from 'node:crypto'
import { decryptSecret, encryptSecret, maskSecret } from '../../src/infrastructure/crypto/secret-encryption'
import { canonicalString, keyFingerprint, parseEd25519PublicKey, verifySignature } from '../../src/infrastructure/crypto/connector-signature'
import { API_KEY_PATTERN, generateApiKey, hashApiKey } from '../../src/infrastructure/crypto/api-key-hashing'
import { isPrivateAddress } from '../../src/infrastructure/providers/url-guard'
import { assertPasswordStrength } from '../../src/modules/auth/password-policy'
import { computeAuditHash, sanitizeMetadata } from '../../src/modules/audit/audit.service'
import { backoffMs } from '../../src/infrastructure/queue/job-queue'
import { metrics } from '../../src/infrastructure/observability/metrics'
import { SYSTEM_ROLES } from '../../src/domain/policies/permissions'
import { definitionSchema } from '../../src/modules/workflows/workflows.service'

describe('secret encryption (AES-256-GCM)', () => {
  it('round-trips and never stores plaintext', () => {
    const { ciphertext } = encryptSecret('sk-live-very-secret', 'tenant-a:secret-1')
    expect(ciphertext).not.toContain('sk-live')
    expect(ciphertext.startsWith('v1:')).toBe(true)
    expect(decryptSecret(ciphertext, 'tenant-a:secret-1')).toBe('sk-live-very-secret')
  })
  it('fails when moved to another tenant (AAD binding)', () => {
    const { ciphertext } = encryptSecret('value', 'tenant-a:s1')
    expect(() => decryptSecret(ciphertext, 'tenant-b:s1')).toThrow()
  })
  it('detects tampering', () => {
    const { ciphertext } = encryptSecret('value', 'a')
    const parts = ciphertext.split(':')
    const data = Buffer.from(parts[3], 'base64')
    data[0] ^= 0xff
    parts[3] = data.toString('base64')
    expect(() => decryptSecret(parts.join(':'), 'a')).toThrow()
  })
  it('masks previews', () => {
    expect(maskSecret('sk-1234567890abcd')).toBe('sk-…abcd')
    expect(maskSecret('short')).toBe('••••')
  })
})

describe('connector signatures (Ed25519)', () => {
  const kp = generateKeyPairSync('ed25519')
  const pem = kp.publicKey.export({ format: 'pem', type: 'spki' }).toString()
  const canonical = canonicalString('post', '/api/v1/connector/heartbeat', '1700000000', 'nonce-abcdef0123456789', '{"a":1}')
  it('builds the documented canonical string', () => {
    expect(canonical.split('\n')).toEqual(['FORGEOPS-CONNECTOR-V1', 'POST', '/api/v1/connector/heartbeat', '1700000000', 'nonce-abcdef0123456789', expect.stringMatching(/^[0-9a-f]{64}$/)])
  })
  it('verifies valid and rejects altered messages or other keys', () => {
    const sig = sign(null, Buffer.from(canonical), kp.privateKey).toString('base64')
    expect(verifySignature(pem, canonical, sig)).toBe(true)
    expect(verifySignature(pem, canonical.replace('POST', 'GET'), sig)).toBe(false)
    const other = generateKeyPairSync('ed25519')
    expect(verifySignature(other.publicKey.export({ format: 'pem', type: 'spki' }).toString(), canonical, sig)).toBe(false)
    expect(verifySignature(pem, canonical, 'not-a-signature')).toBe(false)
  })
  it('accepts raw 32-byte keys and rejects non-Ed25519 keys', () => {
    const raw = kp.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
    expect(keyFingerprint(parseEd25519PublicKey(raw))).toBe(keyFingerprint(parseEd25519PublicKey(pem)))
    const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ format: 'pem', type: 'spki' }).toString()
    expect(() => parseEd25519PublicKey(rsa)).toThrow(/Ed25519/)
  })
})

describe('api keys', () => {
  it('generates recognisable keys whose hash is all that needs storing', () => {
    const k = generateApiKey('test')
    expect(API_KEY_PATTERN.test(k.key)).toBe(true)
    expect(k.key).toContain(k.prefix)
    expect(hashApiKey(k.key)).toBe(k.keyHash)
    expect(k.keyHash).not.toContain(k.key.split('_')[3])
  })
})

describe('SSRF guard', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0', '100.64.0.1'])('blocks %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true)
  })
  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows %s', (ip) => expect(isPrivateAddress(ip)).toBe(false))
})

describe('password policy', () => {
  it('rejects common, email-derived and low-variety passwords', () => {
    expect(() => assertPasswordStrength('password1234', 'a@b.c')).toThrow(/too common/)
    expect(() => assertPasswordStrength('alice-secret-word', 'alice@example.com')).toThrow(/email/)
    expect(() => assertPasswordStrength('aaaabbbbaaaa', 'x@y.z')).toThrow(/variety/)
    expect(() => assertPasswordStrength('correct-horse-battery', 'x@y.z')).not.toThrow()
  })
})

describe('audit helpers', () => {
  it('redacts credential-like metadata keys at any depth', () => {
    expect(sanitizeMetadata({ name: 'x', apiKey: 'k', nested: { password: 'p', ok: 1 }, list: [{ token: 't' }] })).toEqual({ name: 'x', apiKey: '[REDACTED]', nested: { password: '[REDACTED]', ok: 1 }, list: [{ token: '[REDACTED]' }] })
  })
  it('hash chain depends on previous hash and on content', () => {
    const a = computeAuditHash(null, { action: 'x', seq: 1 })
    expect(computeAuditHash(null, { seq: 1, action: 'x' })).toBe(a) // key order independent
    expect(computeAuditHash('other', { action: 'x', seq: 1 })).not.toBe(a)
    expect(computeAuditHash(null, { action: 'y', seq: 1 })).not.toBe(a)
  })
})

describe('queue backoff', () => {
  it('grows exponentially and is capped', () => {
    for (let i = 0; i < 20; i++) {
      expect(backoffMs(1)).toBeLessThanOrEqual(2000)
      expect(backoffMs(30)).toBeLessThanOrEqual(300_000)
      expect(backoffMs(30)).toBeGreaterThanOrEqual(150_000)
    }
  })
})

describe('metrics registry', () => {
  it('renders Prometheus text', () => {
    metrics.inc('unit_test_total', { a: 'b' })
    metrics.observe('unit_test_ms', 42)
    const out = metrics.render()
    expect(out).toContain('unit_test_total{a="b"} 1')
    expect(out).toContain('unit_test_ms_bucket{le="50"} 1')
  })
})

describe('role model', () => {
  it('keeps the hierarchy strictly nested and reserves tenant deletion for owners', () => {
    const set = (k: keyof typeof SYSTEM_ROLES) => new Set(SYSTEM_ROLES[k].permissions)
    for (const p of set('READ_ONLY')) expect(set('MEMBER').has(p)).toBe(true)
    for (const p of set('MEMBER')) expect(set('ADMIN').has(p)).toBe(true)
    for (const p of set('ADMIN')) expect(set('OWNER').has(p)).toBe(true)
    expect(set('ADMIN').has('TENANT_DELETE')).toBe(false)
    expect(set('OWNER').has('TENANT_DELETE')).toBe(true)
    expect([...set('READ_ONLY')].every((p) => p.endsWith('_READ') || p === 'TENANT_READ')).toBe(true)
  })
})

describe('workflow definition validation', () => {
  const agentId = '00000000-0000-4000-8000-000000000000'
  it('rejects duplicate keys and forward references', () => {
    expect(definitionSchema.safeParse({ steps: [{ key: 'a', type: 'agent', agentId, prompt: 'x' }, { key: 'a', type: 'approval', title: 't' }] }).success).toBe(false)
    expect(definitionSchema.safeParse({ steps: [{ key: 'a', type: 'agent', agentId, prompt: '{{steps.b.output}}' }, { key: 'b', type: 'agent', agentId, prompt: 'x' }] }).success).toBe(false)
    expect(definitionSchema.safeParse({ steps: [{ key: 'a', type: 'agent', agentId, prompt: 'x' }, { key: 'b', type: 'agent', agentId, prompt: '{{steps.a.output}}' }] }).success).toBe(true)
  })
})
