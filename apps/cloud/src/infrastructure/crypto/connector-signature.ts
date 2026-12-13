import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto'

/**
 * Edge Connector request signing (Ed25519).
 *
 * Canonical string (UTF-8, "\n" separated):
 *   FORGEOPS-CONNECTOR-V1
 *   <HTTP METHOD upper-case>
 *   <path including query string, exactly as sent>
 *   <timestamp: unix seconds>
 *   <nonce: 16-128 chars [A-Za-z0-9_-]>
 *   <hex sha256 of the raw request body ("" for no body)>
 *
 * Headers: X-Forgeops-Connector-Id, X-Forgeops-Timestamp, X-Forgeops-Nonce,
 *          X-Forgeops-Signature (base64 Ed25519 signature of the canonical string)
 */
export const SIGNATURE_VERSION = 'FORGEOPS-CONNECTOR-V1'

export function canonicalString(method: string, path: string, timestamp: string, nonce: string, body: string): string {
  const bodyHash = createHash('sha256').update(body).digest('hex')
  return [SIGNATURE_VERSION, method.toUpperCase(), path, timestamp, nonce, bodyHash].join('\n')
}

/** Accepts a PEM SPKI key or a raw 32-byte Ed25519 key in base64. Throws on anything else. */
export function parseEd25519PublicKey(input: string): KeyObject {
  const trimmed = input.trim()
  let key: KeyObject
  if (trimmed.startsWith('-----BEGIN PUBLIC KEY-----')) {
    key = createPublicKey(trimmed)
  } else {
    const raw = Buffer.from(trimmed, 'base64')
    if (raw.length !== 32) throw new Error('Public key must be a PEM SPKI key or 32 raw bytes (base64)')
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')
    key = createPublicKey({ key: Buffer.concat([spkiPrefix, raw]), format: 'der', type: 'spki' })
  }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Public key must be Ed25519')
  return key
}

export function publicKeyToPem(key: KeyObject): string {
  return key.export({ format: 'pem', type: 'spki' }).toString()
}

export function keyFingerprint(key: KeyObject): string {
  const der = key.export({ format: 'der', type: 'spki' })
  return `SHA256:${createHash('sha256').update(der).digest('base64url')}`
}

export function verifySignature(publicKeyPem: string, canonical: string, signatureB64: string): boolean {
  try {
    const sig = Buffer.from(signatureB64, 'base64')
    if (sig.length !== 64) return false
    return verify(null, Buffer.from(canonical), createPublicKey(publicKeyPem), sig)
  } catch {
    return false
  }
}
