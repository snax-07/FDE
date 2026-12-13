export const SESSION_COOKIE = 'fo_session'
export const CSRF_COOKIE = 'fo_csrf'
export const CSRF_HEADER = 'x-csrf-token'
export const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
/** Throttle session "last used" writes to one per window. */
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000
