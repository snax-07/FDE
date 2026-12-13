/** Error codes the Cloud API returns. See docs/api/README.md §4. */
export type ApiErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "UNPROCESSABLE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "NETWORK_ERROR"
  | (string & {})

export type ValidationIssue = { path: string; message: string; code?: string }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: ApiErrorCode,
    readonly details?: unknown,
    readonly requestId?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = "ApiError"
  }

  /** Field-level issues from a 400 VALIDATION_ERROR, keyed by path. */
  get fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details)) return {}
    const out: Record<string, string> = {}
    for (const issue of this.details as ValidationIssue[]) {
      if (issue && typeof issue.path === "string" && typeof issue.message === "string" && !out[issue.path]) {
        out[issue.path] = issue.message
      }
    }
    return out
  }

  /** The caller is not signed in (or the session expired). */
  get isUnauthenticated() {
    return this.status === 401
  }

  /**
   * Not visible to this caller. The API returns 404 rather than 403 for
   * resources in other tenants, so "missing" and "not permitted" look the same
   * on purpose — see docs/api/README.md §2.
   */
  get isNotFound() {
    return this.status === 404
  }

  get isForbidden() {
    return this.status === 403
  }

  /** Worth offering a retry button for. */
  get isRetryable() {
    return this.status === 429 || this.status >= 500 || this.code === "NETWORK_ERROR"
  }
}

/** Message to show a user. Never leaks internals: 5xx is deliberately generic. */
export function userMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "NETWORK_ERROR") return "Could not reach the server. Check your connection and try again."
    if (error.status === 429) {
      const wait = error.retryAfterSeconds
      return wait ? `Too many requests. Try again in ${wait} second${wait === 1 ? "" : "s"}.` : "Too many requests. Try again shortly."
    }
    if (error.status >= 500) return "Something went wrong on our side. Try again in a moment."
    return error.message
  }
  if (error instanceof Error && error.message) return error.message
  return "Something went wrong."
}
