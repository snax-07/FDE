import { generateToken, sha256 } from './tokens'

/**
 * API keys look like `fo_<env>_<prefix>_<secret>`. Only the SHA-256 of the full
 * key is stored; `prefix` (random, non-secret) lets users identify keys and lets
 * the server find the row without scanning. Keys are shown exactly once.
 */
export const API_KEY_PATTERN = /^fo_(live|test)_([A-Za-z0-9]{8})_([A-Za-z0-9_-]{32,})$/

export function generateApiKey(env: 'live' | 'test') {
  const prefix = generateToken(12).replace(/[^A-Za-z0-9]/g, '').slice(0, 8).padEnd(8, 'x')
  const secret = generateToken(32)
  const key = `fo_${env}_${prefix}_${secret}`
  return { key, prefix, keyHash: sha256(key) }
}

export function hashApiKey(key: string): string {
  return sha256(key)
}
