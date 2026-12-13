import pino, { type LoggerOptions } from 'pino'
import ENV from './env'

/**
 * Paths that must never reach log output. Pino replaces them with "[REDACTED]".
 * Keep in sync with any new credential-bearing field.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["x-forgeops-signature"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.apiKey',
  '*.secret',
  '*.value',
  '*.enrollmentToken',
  '*.tokenHash',
  '*.keyHash',
  '*.ciphertext',
]

export const loggerOptions: LoggerOptions = {
  name: 'forgeops-cloud',
  level: ENV.NODE_ENV === 'test' ? 'silent' : ENV.LOG_LEVEL,
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  base: { service: 'forgeops-cloud', env: ENV.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
}

export const logger = pino(loggerOptions)
export default logger
