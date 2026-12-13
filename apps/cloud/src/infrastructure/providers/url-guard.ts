import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import ENV from '../../config/env'
import { unprocessable } from '../../domain/errors'

/** True for loopback, RFC1918, link-local (incl. cloud metadata 169.254.169.254), CGNAT, ULA and unspecified ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7))
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80')
}

/**
 * SSRF defence for tenant-supplied provider URLs: only http(s), no
 * credentials in the URL, and (unless explicitly allowed for local dev) the
 * host must not resolve to a private/loopback/metadata address. Redirects are
 * never followed by the adapters, so a public host cannot bounce us inward.
 * Re-checked at call time to limit DNS-rebinding windows.
 */
export async function assertSafeProviderUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw unprocessable('Base URL is not a valid URL', 'INVALID_URL')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw unprocessable('Base URL must use http or https', 'INVALID_URL')
  if (url.username || url.password) throw unprocessable('Base URL must not contain credentials', 'INVALID_URL')
  if (ENV.ALLOW_PRIVATE_PROVIDER_URLS) return url
  if (url.protocol !== 'https:') throw unprocessable('Base URL must use https', 'INVALID_URL')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address)
  if (addresses.length === 0) throw unprocessable('Base URL host could not be resolved', 'INVALID_URL')
  if (addresses.some(isPrivateAddress)) throw unprocessable('Base URL must not point to a private or internal address', 'PRIVATE_URL')
  return url
}
