import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import ENV from '../../config/env'

/**
 * AES-256-GCM envelope for tenant secrets (provider API keys etc.).
 * Ciphertext format: "v<keyVersion>:<iv b64>:<tag b64>:<data b64>".
 * The tenant id and secret id are bound as additional authenticated data so a
 * ciphertext copied into another tenant's row fails to decrypt.
 * Production deployments should move the key-encryption key into a KMS/HSM
 * (see RESCURE.md, Part 5); this module is the single integration point.
 */
type Keyring = Map<number, Buffer>

function parseKeys(raw: string): Keyring {
  const ring: Keyring = new Map()
  for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^v(\d+):(.+)$/.exec(part)
    if (!m) throw new Error('SECRET_ENCRYPTION_KEYS entries must look like "v1:<base64 32 bytes>"')
    const key = Buffer.from(m[2], 'base64')
    if (key.length !== 32) throw new Error(`Secret encryption key v${m[1]} must decode to 32 bytes`)
    ring.set(Number(m[1]), key)
  }
  if (ring.size === 0) throw new Error('SECRET_ENCRYPTION_KEYS is empty')
  return ring
}

const keyring = parseKeys(ENV.SECRET_ENCRYPTION_KEYS)
export const currentKeyVersion = Math.max(...keyring.keys())

export function encryptSecret(plaintext: string, aad: string): { ciphertext: string; keyVersion: number } {
  const key = keyring.get(currentKeyVersion)!
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(aad))
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    ciphertext: `v${currentKeyVersion}:${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`,
    keyVersion: currentKeyVersion,
  }
}

export function decryptSecret(ciphertext: string, aad: string): string {
  const m = /^v(\d+):([^:]+):([^:]+):(.*)$/.exec(ciphertext)
  if (!m) throw new Error('Malformed secret ciphertext')
  const key = keyring.get(Number(m[1]))
  if (!key) throw new Error(`Secret encryption key v${m[1]} is not configured`)
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(m[2], 'base64'))
  decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(Buffer.from(m[3], 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(m[4], 'base64')), decipher.final()]).toString('utf8')
}

/** Safe preview for UIs, e.g. "sk-…9f2c". Never reveals more than the last 4 chars. */
export function maskSecret(plaintext: string): string {
  if (plaintext.length <= 8) return '••••'
  return `${plaintext.slice(0, 3)}…${plaintext.slice(-4)}`
}
