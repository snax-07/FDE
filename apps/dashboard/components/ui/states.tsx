"use client"

import type { ReactNode } from "react"
import { ApiError, userMessage } from "@/lib/api/errors"
import { Icon, type IconName } from "@/components/ui/icons"

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="empty-state" style={{ flexDirection: "row", gap: 10, padding: 40 }}>
      <Spinner />
      <span className="dim">{label}</span>
    </div>
  )
}

/** Placeholder rows shaped like the table they stand in for, not a spinner. */
export function SkeletonTable({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  const widths = ["42%", "22%", "30%", "18%", "26%", "14%"]
  return (
    <div className="skeleton-rows" aria-hidden="true">
      {Array.from({ length: rows }).map((_, r) => (
        <div className="skeleton-row" key={r}>
          {Array.from({ length: cols }).map((_, c) => (
            <span
              className="skeleton"
              key={c}
              style={{ flex: c === 0 ? "1 1 auto" : "0 0 auto", width: c === 0 ? widths[r % widths.length] : 70, height: c === 0 ? 13 : 11 }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="metric-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="metric-card" key={i}>
          <span className="skeleton" style={{ width: "46%" }} />
          <span className="skeleton" style={{ height: 30, margin: "14px 0 10px", width: "34%" }} />
          <span className="skeleton" style={{ width: "58%", height: 10 }} />
        </div>
      ))}
    </div>
  )
}

/**
 * One error surface for every page. 401 is not an error the user can act on —
 * the shell handles signing out — so it renders as a plain line rather than a
 * retry prompt that would never work.
 */
export function ErrorState({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const api = error instanceof ApiError ? error : null
  const tone: IconName = api?.isNotFound ? "search" : api?.isForbidden ? "shield" : "alert"
  return (
    <div className="empty-state">
      <span className="empty-art" style={{ color: api?.isForbidden ? "var(--warn)" : "var(--bad)" }}>
        <Icon name={tone} size={24} />
      </span>
      <strong>{title ?? (api?.isNotFound ? "Not found" : api?.isForbidden ? "Not permitted" : "Something went wrong")}</strong>
      <p>{userMessage(error)}</p>
      {api?.requestId ? <p className="dim" style={{ fontSize: "var(--t-xs)", marginTop: 6 }}>Request id: <code>{api.requestId}</code></p> : null}
      {onRetry && (!api || api.isRetryable) ? (
        <button type="button" className="button" style={{ marginTop: 18 }} onClick={onRetry}>
          <Icon name="refresh" size={15} />
          Try again
        </button>
      ) : null}
    </div>
  )
}

export function EmptyState({
  title, description, action, icon = "sparkle",
}: { title: string; description?: string; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="empty-state">
      <span className="empty-art"><Icon name={icon} size={24} /></span>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {action ? <div className="empty-actions">{action}</div> : null}
    </div>
  )
}

/** Wraps the three states every list page has, so pages stay readable. */
export function Async<T>({
  query, children, empty, loadingLabel, skeleton,
}: {
  query: { data: T | undefined; isPending: boolean; isError: boolean; error: unknown; refetch: () => void }
  children: (data: T) => ReactNode
  empty?: ReactNode
  loadingLabel?: string
  /** Render a shaped placeholder instead of a spinner while the first load runs. */
  skeleton?: ReactNode
}) {
  if (query.isPending) return <>{skeleton ?? <Loading label={loadingLabel} />}</>
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  if (!query.data) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>
  return <>{children(query.data)}</>
}
