import { unprocessable } from '../../domain/errors'

// Small offline deny-list of the most common breached passwords (≥12 chars variants).
// Production should additionally check a k-anonymity breach corpus (see RESCURE.md).
const COMMON = new Set([
  'password1234', 'password12345', 'password123456', 'passwordpassword', '123456789012', '1234567890123',
  'qwertyuiop12', 'qwertyuiop123', 'qwerty123456', 'iloveyou1234', 'administrator', 'letmein12345',
  'welcome12345', 'changeme1234', 'abc123456789', 'aaaaaaaaaaaa', '111111111111', 'football1234',
  'monkey123456', 'superman1234', 'trustno11234', 'forgeops1234', 'forgeops12345', 'p@ssw0rd1234',
])

/**
 * NIST 800-63B style: length over composition. Rejects common passwords,
 * passwords containing the email's local part, and low-variety strings.
 */
export function assertPasswordStrength(password: string, email: string) {
  const lower = password.toLowerCase()
  if (COMMON.has(lower)) throw unprocessable('This password is too common; choose another', 'WEAK_PASSWORD')
  const local = email.split('@')[0]?.toLowerCase() ?? ''
  if (local.length >= 4 && lower.includes(local)) throw unprocessable('Password must not contain your email name', 'WEAK_PASSWORD')
  if (new Set(password).size < 5) throw unprocessable('Password needs more variety of characters', 'WEAK_PASSWORD')
}
