/**
 * The Cloud API issues two cookies on login: `fo_session` (HttpOnly) and
 * `fo_csrf` (readable). Every unsafe method must echo the CSRF value in the
 * `X-CSRF-Token` header — see docs/api/README.md §1.
 */
export const CSRF_COOKIE = "fo_csrf"
export const CSRF_HEADER = "X-CSRF-Token"

export function readCsrfToken(): string | null {
  if (typeof document === "undefined") return null
  for (const part of document.cookie.split(";")) {
    const [rawName, ...rest] = part.split("=")
    if (rawName?.trim() === CSRF_COOKIE) {
      const value = rest.join("=").trim()
      return value ? decodeURIComponent(value) : null
    }
  }
  return null
}

/**
 * Login returns the token in the body as well, because the cookie may not be
 * visible to this document yet on the very next render.
 */
let fallbackToken: string | null = null

export function rememberCsrfToken(token: string | null | undefined) {
  fallbackToken = token ?? null
}

export function currentCsrfToken(): string | null {
  return readCsrfToken() ?? fallbackToken
}

export function clearCsrfToken() {
  fallbackToken = null
}
