import { ApiError } from "@/lib/api/errors"
import { apiV1 } from "@/lib/config/env"
import { CSRF_HEADER, currentCsrfToken } from "@/lib/auth/csrf"

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

const UNSAFE: ReadonlySet<HttpMethod> = new Set(["POST", "PUT", "PATCH", "DELETE"])

export type RequestOptions = {
  method?: HttpMethod
  body?: unknown
  /** Appended as a query string; undefined and null values are dropped. */
  query?: Record<string, string | number | boolean | undefined | null>
  signal?: AbortSignal
  /** Milliseconds before the request is aborted. Default 30s, matching the API. */
  timeoutMs?: number
}

/** Success envelope: `{ data }`, optionally with `meta` for lists. */
export type Envelope<T> = { data: T; meta?: PageMeta }
export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number }
export type Paged<T> = { data: T[]; meta: PageMeta }

type ErrorBody = { error?: { code?: string; message?: string; details?: unknown; requestId?: string } }

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = new URL(`${apiV1}${path}`)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue
      url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

/**
 * Combines the caller's signal with a timeout so a hung request cannot leave a
 * query spinning forever. AbortSignal.any is available in every browser that
 * runs React 19.
 */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; done: () => void } {
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  return { signal: combined, done: () => undefined }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<Envelope<T>> {
  const method = options.method ?? "GET"
  const hasBody = options.body !== undefined
  const headers: Record<string, string> = { Accept: "application/json" }
  if (hasBody) headers["Content-Type"] = "application/json"

  if (UNSAFE.has(method)) {
    const csrf = currentCsrfToken()
    // Send it when we have it. If we do not, the API answers 403 and the caller
    // is told to sign in again — better than silently sending nothing.
    if (csrf) headers[CSRF_HEADER] = csrf
  }

  const { signal } = withTimeout(options.signal, options.timeoutMs ?? 30_000)

  let response: Response
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: "include",
      cache: "no-store",
      signal,
      ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
    })
  } catch (cause) {
    if (options.signal?.aborted) throw cause
    const aborted = cause instanceof DOMException && cause.name === "TimeoutError"
    throw new ApiError(
      aborted ? "The request timed out." : "Could not reach the server.",
      0,
      "NETWORK_ERROR",
      undefined,
      undefined,
    )
  }

  const requestId = response.headers.get("X-Request-Id") ?? undefined

  if (response.status === 204) return { data: undefined as T }

  const text = await response.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      if (response.ok) {
        throw new ApiError("The server returned a malformed response.", 502, "INTERNAL_ERROR", undefined, requestId)
      }
    }
  }

  if (!response.ok) {
    const body = (parsed ?? {}) as ErrorBody
    const retryAfter = Number(response.headers.get("Retry-After"))
    throw new ApiError(
      body.error?.message ?? `Request failed with status ${response.status}`,
      response.status,
      body.error?.code ?? "INTERNAL_ERROR",
      body.error?.details,
      body.error?.requestId ?? requestId,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    )
  }

  const envelope = (parsed ?? {}) as Partial<Envelope<T>>
  // Every 2xx body from this API is `{ data, meta? }`.
  return { data: envelope.data as T, meta: envelope.meta }
}

/** Unwraps to `data` for endpoints that return a single object. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await request<T>(path, options)).data
}

/** Keeps `meta` for paginated list endpoints. */
export async function apiList<T>(path: string, options: RequestOptions = {}): Promise<Paged<T>> {
  const result = await request<T[]>(path, options)
  return {
    data: result.data ?? [],
    meta: result.meta ?? { page: 1, pageSize: result.data?.length ?? 0, total: result.data?.length ?? 0, totalPages: 1 },
  }
}
