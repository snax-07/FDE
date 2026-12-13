"use client"

import {
  useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from "react"
import { Spinner } from "@/components/ui/states"
import { Icon, type IconName } from "@/components/ui/icons"

/* ------------------------------------------------------------------ button */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean
  variant?: "default" | "primary" | "secondary" | "ghost" | "danger" | "text"
  size?: "compact" | "default" | "large"
  icon?: IconName
  iconAfter?: IconName
}

export function Button({ children, loading, variant = "default", size = "default", icon, iconAfter, ...rest }: ButtonProps) {
  // Appearance belongs to the stylesheet, not to inline styles: a variant
  // defined here as a hex value cannot follow the design tokens.
  const base = variant === "text" ? "text-button" : "button"
  const modifier = variant === "default" || variant === "text" ? "" : ` ${variant}`
  const sizing = size === "default" || variant === "text" ? "" : ` ${size}`
  // A primary action carries its forward affordance in an accent circle, the
  // way the reference does — the fill stays black.
  const trailing =
    iconAfter && !loading ? (
      variant === "primary" ? (
        <span className="btn-dot" aria-hidden><Icon name={iconAfter} size={size === "compact" ? 12 : 14} /></span>
      ) : (
        <Icon name={iconAfter} size={15} />
      )
    ) : null

  return (
    <button
      type="button"
      {...rest}
      className={`${base}${modifier}${sizing}${rest.className ? ` ${rest.className}` : ""}`}
      disabled={rest.disabled || loading}
      data-variant={variant}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={size === "large" ? 17 : 15} /> : null}
      {children}
      {trailing}
    </button>
  )
}

export function IconButton({
  label, icon, size = 16, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: IconName; size?: number }) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      data-tip={label}
      className={`icon-button tip${rest.className ? ` ${rest.className}` : ""}`}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}

/* ------------------------------------------------------------------- forms */

export function Field({
  label, hint, error, required, children,
}: { label: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="form-field">
      <span>
        {label}
        {required ? <span className="required" aria-hidden> *</span> : null}
      </span>
      {children}
      {error ? <small className="form-error" role="alert">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  )
}

export function Select({ chevron = true, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { chevron?: boolean }) {
  return (
    <span className="select-wrap">
      <select {...rest} />
      {chevron ? <Icon name="chevronDown" size={14} className="chevron" /> : null}
    </span>
  )
}

export function SearchInput({
  value, onChange, placeholder = "Search…",
}: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search-box">
      <Icon name="search" size={16} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {value ? (
        <button type="button" className="icon-button" style={{ height: 24, width: 24 }} aria-label="Clear search" onClick={() => onChange("")}>
          <Icon name="x" size={13} />
        </button>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ badges */

const BADGE_CLASS: Record<string, string> = { ok: "good", warn: "warn", bad: "bad", info: "info", accent: "accent", muted: "" }
export type Tone = "ok" | "warn" | "bad" | "info" | "accent" | "muted"

export function Badge({ tone, live, children }: { tone?: Tone; live?: boolean; children: ReactNode }) {
  return <span className={`badge ${BADGE_CLASS[tone ?? "muted"]}${live ? " live" : ""}`.trim()}>{children}</span>
}

/** Status → tone mapping, shared so a status never looks different per page. */
export function statusTone(status: string): Tone {
  switch (status) {
    case "SUCCEEDED": case "ACTIVE": case "ONLINE": case "HEALTHY": case "operational":
    case "APPROVED": case "COMPLETED": case "VERIFIED": case "ok":
      return "ok"
    case "RUNNING": case "QUEUED": case "RETRYING": case "WAITING_FOR_APPROVAL": case "PENDING":
    case "DRAFT": case "UNVERIFIED": case "degraded": case "DEGRADED": case "PAUSED": case "ENROLLING":
      return "warn"
    case "FAILED": case "TIMED_OUT": case "DEAD": case "REVOKED": case "FAILING": case "down":
    case "CANCELLED": case "CANCELED": case "REJECTED": case "EXPIRED": case "OFFLINE": case "ERROR":
      return "bad"
    default:
      return "muted"
  }
}

/** Statuses that mean "still moving" — the dot pulses so a stale tab is obvious. */
const MOVING = new Set(["RUNNING", "QUEUED", "RETRYING", "WAITING_FOR_APPROVAL", "ENROLLING"])

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={statusTone(status)} live={MOVING.has(status)}>
      {status.toLowerCase().replace(/_/g, " ")}
    </Badge>
  )
}

export function Chip({ on, onClick, children }: { on?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" className={on ? "chip on" : "chip"} onClick={onClick} aria-pressed={on}>
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ panels */

export function Panel({
  title, description, icon, action, children, footer, flush, className,
}: {
  title?: ReactNode
  description?: ReactNode
  icon?: IconName
  action?: ReactNode
  children: ReactNode
  footer?: ReactNode
  flush?: boolean
  className?: string
}) {
  return (
    <section className={`panel${className ? ` ${className}` : ""}`}>
      {title ? (
        <div className="panel-heading">
          <div className="row" style={{ minWidth: 0 }}>
            {icon ? <span className="icon"><Icon name={icon} size={16} /></span> : null}
            <div style={{ minWidth: 0 }}>
              <strong>{title}</strong>
              {description ? <p>{description}</p> : null}
            </div>
          </div>
          {action}
        </div>
      ) : null}
      {flush ? children : <div className="panel-body">{children}</div>}
      {footer ? <div className="panel-foot">{footer}</div> : null}
    </section>
  )
}

/** A labelled figure. `href` turns the whole card into a link to the detail list. */
export function Stat({
  label, value, hint, icon, tone = "muted", href, children,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: IconName
  tone?: "muted" | "dark" | "accent" | "good" | "warn" | "bad" | "info"
  href?: string
  children?: ReactNode
}) {
  const body = (
    <>
      <div className="metric-top">
        <span>{label}</span>
        {icon ? <span className={`metric-icon ${tone}`}><Icon name={icon} size={15} /></span> : null}
      </div>
      <div className="metric-value">{value}</div>
      {hint ? <div className="metric-bottom"><span>{hint}</span></div> : null}
      {children}
    </>
  )
  if (href) {
    return <a className="metric-card" href={href}>{body}</a>
  }
  return <div className="metric-card">{body}</div>
}

export function KeyValue({ rows }: { rows: Array<{ k: ReactNode; v: ReactNode } | null | false> }) {
  return (
    <div className="kv">
      {rows.filter(Boolean).map((r, i) => {
        const row = r as { k: ReactNode; v: ReactNode }
        return (
          <div className="kv-row" key={i}>
            <span>{row.k}</span>
            <div>{row.v}</div>
          </div>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------- tabs */

export function Tabs<T extends string>({
  value, onChange, tabs,
}: { value: T; onChange: (v: T) => void; tabs: Array<{ id: T; label: string; count?: number }> }) {
  return (
    <div className="page-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          className={t.id === value ? "tab on" : "tab"}
          onClick={() => onChange(t.id)}
        >
          {t.label}
          {typeof t.count === "number" ? <span className="dim"> {t.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>({
  value, onChange, options,
}: { value: T; onChange: (v: T) => void; options: Array<{ id: T; label: string }> }) {
  return (
    <div className="seg" role="group">
      {options.map((o) => (
        <button key={o.id} type="button" className={o.id === value ? "on" : ""} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------- menus */

/** Closes on outside click and on Escape; callers only manage `open`. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close() }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, close])
  return ref
}

/* ------------------------------------------------------------------ modals */

/**
 * Modal with the accessibility basics that are easy to forget: focus moves in,
 * Escape closes, the backdrop closes, and the page behind does not scroll.
 */
export function Modal({
  open, onClose, title, description, children, actions, wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  actions?: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()

  // Callers pass an inline arrow (onClose={() => setOpen(false)}), so onClose
  // has a new identity on every parent render. Keeping it in a ref lets the
  // effect below depend on `open` alone: typing in a field re-renders the
  // parent, and if that tore this effect down and set it up again it would
  // restore focus to the trigger and then re-focus the top of the dialog,
  // pulling the caret out of the field after every keystroke.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current()
      if (e.key !== "Tab" || !ref.current) return
      // Keep Tab inside the dialog; without this, focus walks the page behind.
      const focusable = ref.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener("keydown", onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    // Open on the first field rather than the close button in the header,
    // which is what plain document order would otherwise hand us.
    const dialog = ref.current
    const start =
      dialog?.querySelector<HTMLElement>("input:not([disabled]),textarea:not([disabled]),select:not([disabled])")
      ?? dialog?.querySelector<HTMLElement>("button:not([disabled])")
    start?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} style={wide ? { maxWidth: 760 } : undefined}>
        <div className="modal-head">
          <div className="row spread">
            <strong id={titleId}>{title}</strong>
            <IconButton label="Close" icon="x" onClick={onClose} />
          </div>
          {description ? <p className="modal-description">{description}</p> : null}
        </div>
        {children}
        {actions ? <div className="modal-actions">{actions}</div> : null}
      </div>
    </div>
  )
}

type ConfirmProps = {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: ReactNode
  confirmLabel?: string
  phrase?: string
  busy?: boolean
}

/**
 * Destructive actions that require typing an exact phrase to confirm. The body
 * is a separate component so closing the dialog unmounts it, which clears the
 * typed phrase without an effect that would re-run on every open.
 */
export function ConfirmDialog(props: ConfirmProps) {
  if (!props.open) return null
  return <ConfirmBody {...props} />
}

function ConfirmBody({
  open, onClose, onConfirm, title, description, confirmLabel = "Confirm", phrase, busy,
}: ConfirmProps) {
  const [typed, setTyped] = useState("")
  const blocked = Boolean(phrase) && typed.trim() !== phrase
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} disabled={blocked} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="stack">
        <div className="notice bad">
          <span className="icon"><Icon name="alert" size={16} /></span>
          <div>{description}</div>
        </div>
        {phrase ? (
          <Field label={`Type ${phrase} to confirm`}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}

export function CopyButton({ value, label = "Copy", compact }: { value: string; label?: string; compact?: boolean }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  return (
    <Button
      size={compact ? "compact" : "default"}
      icon={done ? "check" : "copy"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setDone(true)
        } catch {
          // Clipboard is blocked outside a secure context; the value is on
          // screen and selectable, so this is not worth an error dialog.
        }
      }}
    >
      {done ? "Copied" : label}
    </Button>
  )
}

/* -------------------------------------------------------------- pagination */

export function Pagination({ meta, onPage }: { meta: { page: number; totalPages: number; total: number }; onPage: (p: number) => void }) {
  if (meta.totalPages <= 1) return null
  return (
    <div className="table-footer">
      <span><strong>{meta.total.toLocaleString()}</strong> total</span>
      <div className="row" style={{ gap: 6 }}>
        <Button size="compact" icon="chevronLeft" onClick={() => onPage(meta.page - 1)} disabled={meta.page <= 1}>Previous</Button>
        <span className="page-number">{meta.page} / {meta.totalPages}</span>
        <Button size="compact" iconAfter="chevronRight" onClick={() => onPage(meta.page + 1)} disabled={meta.page >= meta.totalPages}>Next</Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ charts */

/**
 * Sparkline and bar chart are hand-drawn SVG on purpose: both read a handful
 * of numbers that the API already returns, and a charting library would be a
 * dependency per screen that needs one.
 */
export function Sparkline({ points, tone = "accent", height = 28 }: { points: number[]; tone?: "accent" | "ok" | "bad"; height?: number }) {
  if (points.length < 2) return null
  const max = Math.max(...points, 1)
  const min = Math.min(...points, 0)
  const span = max - min || 1
  const w = 100
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * w).toFixed(2)},${(height - ((p - min) / span) * (height - 3) - 1.5).toFixed(2)}`)
    .join(" ")
  const stroke = tone === "ok" ? "var(--ok)" : tone === "bad" ? "var(--bad)" : "var(--accent)"
  return (
    <svg className="metric-spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} L${w},${height} L0,${height} Z`} fill={stroke} opacity={0.08} />
      <path d={d} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Bars({
  data, legend,
}: {
  data: Array<{ label: string; primary: number; secondary?: number; title?: string; tone?: Tone }>
  legend?: Array<{ label: string; color: string }>
}) {
  const max = Math.max(1, ...data.map((d) => d.primary + (d.secondary ?? 0)))
  return (
    <>
      <div className="bars">
        {data.map((d) => (
          <div
            className="bar-col"
            key={d.label}
            data-tone={d.tone && d.tone !== "accent" ? d.tone : undefined}
            title={d.title ?? `${d.label}: ${d.primary}`}
          >
            <div className="bar-stack">
              {d.secondary ? <i style={{ height: `${(d.secondary / max) * 100}%` }} /> : null}
              <i style={{ height: `${(d.primary / max) * 100}%` }} />
            </div>
            <span>{d.label}</span>
          </div>
        ))}
      </div>
      {legend ? (
        <div className="chart-legend" style={{ marginTop: 14 }}>
          {legend.map((l) => (
            <span key={l.label}><i style={{ background: l.color }} />{l.label}</span>
          ))}
        </div>
      ) : null}
    </>
  )
}

export function Meter({ value, max = 100, tone }: { value: number; max?: number; tone?: "good" | "warn" | "bad" }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100))
  return <div className="meter"><i className={tone} style={{ width: `${pct}%` }} /></div>
}
