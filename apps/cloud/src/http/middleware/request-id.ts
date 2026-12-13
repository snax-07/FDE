import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

const SAFE_ID = /^[A-Za-z0-9._:-]{8,128}$/

/**
 * Correlation id: honour a well-formed inbound X-Request-Id (from the reverse
 * proxy / dashboard) so one id follows a request across hops; otherwise mint one.
 * The value is echoed back in the X-Request-Id response header and in every
 * log line and error body.
 */
export function genReqId(req: IncomingMessage): string {
  const incoming = req.headers['x-request-id']
  const value = Array.isArray(incoming) ? incoming[0] : incoming
  return value && SAFE_ID.test(value) ? value : randomUUID()
}
