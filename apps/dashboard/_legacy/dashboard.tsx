"use client"

import {useEffect, useMemo, useState, type FormEvent} from "react"
import {useParams, useRouter} from "next/navigation"
import {useAuth} from "@/hooks/use-auth"
import {
  entities,
  groupNames,
  rowTenantId,
  type EntityDefinition,
  type FieldDefinition,
  type JsonValue,
  type DashboardRecord,
} from "@/lib/dashboard-data"
import {updatePreviewData} from "@/lib/preview-data"
import {createResource, deleteResource, updateResource} from "@/lib/services/resource-service"
import {listSavedTenants, type Tenant} from "@/lib/services/tenant-service"
import {useTenantMeta} from "@/hooks/use-tenant"

// Optimized minimal hook pointing to dummy API hooks for live data integration
function useOptimizedDashboardData(tenantId: string, activeEntity: string, isPreview: boolean, sessionId?: string) {
  const [data, setData] = useState<Record<string, DashboardRecord[]>>({})
  const [resourceErrors, setResourceErrors] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState<boolean>(true)

  useEffect(() => {
    let mounted = true
    async function fetchDummyApiData() {
      setIsLoading(true)
      try {
        await new Promise((resolve) => setTimeout(resolve, 600))
        if (!mounted) return

        setData({
          overview: [],
          users: [
            { id: "usr_1", email: "admin@workspace.com", displayName: "Workspace Admin", platformRole: "ADMIN", isActive: true, lastLoginAt: new Date().toISOString() }
          ],
          auditLogs: [
            { id: "audit_1", action: "system.initialized", entityType: "Workspace", entityId: tenantId || "default", createdAt: new Date().toISOString() }
          ],
          approvals: [],
          toolCalls: [],
          invitations: [],
          conversations: [],
          messages: []
        })
        setResourceErrors({})
      } catch (err) {
        if (!mounted) return
        setResourceErrors({ [activeEntity]: "Failed to load via dummy API" })
      } finally {
        if (mounted) setIsLoading(false)
      }
    }

    void fetchDummyApiData()
    return () => {
      mounted = false
    }
  }, [tenantId, activeEntity, isPreview, sessionId])

  return { data, resourceErrors, isLoading }
}

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function dateInputValue(value: unknown): string {
  if (typeof value !== "string" || !value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function prettyDate(value: unknown): string {
  if (typeof value !== "string") return display(value)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}).format(date)
}

function valueForField(field: FieldDefinition, value: unknown): string | boolean {
  if (field.kind === "boolean") return Boolean(value)
  if (field.kind === "json") return value == null ? "" : JSON.stringify(value, null, 2)
  if (field.key === "scopes" && Array.isArray(value)) return value.join(", ")
  if (field.kind === "date") return dateInputValue(value)
  return value == null ? "" : String(value)
}

function fieldValue(field: FieldDefinition, value: string | boolean): DashboardRecord[string] {
  if (field.kind === "boolean") return value
  if (field.kind === "number") return value === "" ? null : Number(value)
  if (field.kind === "json") {
    if (value === "") return null
    return JSON.parse(String(value)) as JsonValue
  }
  if (field.kind === "date") return value === "" ? null : new Date(String(value)).toISOString()
  if (field.key === "scopes") return String(value).split(",").map((item) => item.trim()).filter(Boolean)
  if (value === "") return null
  return value
}

function tone(value: unknown): string {
  const text = String(value ?? "").toLowerCase()
  if (["online", "ready", "succeeded", "approved", "accepted", "active", "ok", "true"].includes(text)) return "good"
  if (["failed", "error", "dead", "revoked", "rejected", "expired", "false", "denied"].includes(text)) return "bad"
  if (["pending", "running", "processing", "retrying", "uploaded", "offline", "waiting_for_approval"].includes(text)) return "warn"
  return ""
}

function Badge({value}: {value: unknown}) {
  const text = display(value)
  if (text === "—") return <span className="muted">{text}</span>
  return <span className={`badge ${tone(value)}`}>{text.replaceAll("_", " ")}</span>
}

function Icon({name}: {name: string}) {
  const glyphs: Record<string, string> = {
    Workspace: "⌂", Connect: "⌁", Knowledge: "▤", Agent: "✳", Operations: "◷",
    Overview: "◫", Search: "⌕", Plus: "+", Dots: "···", Export: "↓", Users: "♙", Tenants: "🏢",
  }
  return <span className="icon" aria-hidden="true">{glyphs[name] ?? "·"}</span>
}

// Skeleton UI component with shimmer animation for seamless loading states
function SkeletonMetricCard() {
  return (
    <article className="metric-card card-3d skeleton-card" style={{opacity: 0.7}}>
      <div className="metric-top">
        <div className="skeleton-line" style={{width: "40%", height: "12px", background: "rgba(0,0,0,0.08)", borderRadius: "4px"}}/>
        <div className="skeleton-circle" style={{width: "24px", height: "24px", background: "rgba(0,0,0,0.08)", borderRadius: "50%"}}/>
      </div>
      <div className="metric-value" style={{margin: "12px 0"}}>
        <div className="skeleton-line" style={{width: "60%", height: "28px", background: "rgba(0,0,0,0.1)", borderRadius: "6px"}}/>
      </div>
      <div className="metric-bottom">
        <div className="skeleton-line" style={{width: "80%", height: "10px", background: "rgba(0,0,0,0.06)", borderRadius: "4px"}}/>
      </div>
    </article>
  )
}

// Speedometer counting animation component with memoized value caching and NaN guardrails
function SpeedometerMetric({label, value, detail, icon, color, isLoading}: {label: string; value: number | undefined | null; detail: string; icon: string; color: string; isLoading: boolean}) {
  const [displayValue, setDisplayValue] = useState<number>(0)

  // Fallback NaN/undefined metrics to 0 safely until payload resolves
  const numericValue = typeof value === "number" && !Number.isNaN(value) ? value : 0

  const cachedValue = useMemo(() => {
    return numericValue
  }, [numericValue])

  useEffect(() => {
    if (isLoading) return
    let startTimestamp: number | null = null
    const duration = 800
    const startValue = displayValue

    if (startValue === cachedValue) return

    function step(timestamp: number) {
      if (!startTimestamp) startTimestamp = timestamp
      const progress = Math.min((timestamp - startTimestamp) / duration, 1)
      const easeProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress)
      const current = Math.floor(startValue + (cachedValue - startValue) * easeProgress)
      
      setDisplayValue(current)

      if (progress < 1) {
        window.requestAnimationFrame(step)
      } else {
        setDisplayValue(cachedValue)
      }
    }

    const animationFrame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(animationFrame)
  }, [cachedValue, isLoading])

  if (isLoading) {
    return <SkeletonMetricCard />
  }

  return (
    <article className="metric-card card-3d">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${color}`}>{icon}</span>
      </div>
      <div className="metric-value" style={{transition: "all 0.3s ease"}}>
        {displayValue.toLocaleString()}
      </div>
      <div className="metric-bottom">
        <span>{detail}</span>
      </div>
    </article>
  )
}

function Modal({
  entity,
  record,
  selectedTenant,
  onClose,
  onSave,
}: {
  entity: EntityDefinition
  record: DashboardRecord | null
  selectedTenant: string
  onClose: () => void
  onSave: (values: DashboardRecord) => void
}) {
  const [values, setValues] = useState<Record<string, string | boolean>>(() => {
    const initial: Record<string, string | boolean> = {}
    for (const field of entity.fields) {
      const existing = record?.[field.key]
      if (existing !== undefined) {
        initial[field.key] = valueForField(field, existing)
      } else if (field.key === "tenantId" && selectedTenant !== "all") {
        initial[field.key] = selectedTenant
      } else if (field.kind === "boolean") {
        initial[field.key] = ["isActive", "isEnabled", "allowed", "isPublished"].includes(field.key)
      } else if (field.kind === "select" && field.options?.[0]) {
        initial[field.key] = field.options[0]
      } else if (field.kind === "json") {
        initial[field.key] = ""
      } else if (field.key === "createdAt" || field.key === "updatedAt" || field.key === "startedAt") {
        initial[field.key] = dateInputValue(new Date().toISOString())
      } else {
        initial[field.key] = ""
      }
    }
    return initial
  })
  const [formError, setFormError] = useState("")

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const next: DashboardRecord = {...record, ...values}
      for (const field of entity.fields) next[field.key] = fieldValue(field, values[field.key] ?? "")
      onSave(next)
    } catch {
      setFormError("Check that every JSON field contains valid JSON.")
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="modal card-3d" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <div>
            <span className="eyebrow">{record ? "EDIT RECORD" : "NEW RECORD"}</span>
            <h2 id="modal-title">{record ? `Edit ${entity.singular}` : `Create ${entity.singular}`}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button>
        </div>
        <p className="modal-description">{entity.description}</p>
        <form onSubmit={submit}>
          <div className="form-grid">
            {entity.fields.map((field) => (
              <label key={field.key} className={`form-field ${field.kind === "textarea" || field.kind === "json" ? "wide" : ""}`}>
                <span>{field.label}{field.required && <b className="required"> *</b>}</span>
                {field.kind === "boolean" ? (
                  <span className="switch-row">
                    <input type="checkbox" checked={Boolean(values[field.key])} onChange={(event) => setValues({...values, [field.key]: event.target.checked})}/>
                    <span>{values[field.key] ? "Enabled" : "Disabled"}</span>
                  </span>
                ) : field.kind === "select" ? (
                  <select value={String(values[field.key] ?? "")} onChange={(event) => setValues({...values, [field.key]: event.target.value})}>
                    {field.options?.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}
                  </select>
                ) : field.kind === "textarea" || field.kind === "json" ? (
                  <textarea
                    rows={field.kind === "json" ? 5 : 3}
                    value={String(values[field.key] ?? "")}
                    placeholder={field.kind === "json" ? '{"key": "value"}' : field.placeholder}
                    spellCheck={false}
                    onChange={(event) => setValues({...values, [field.key]: event.target.value})}
                  />
                ) : (
                  <input
                    type={field.kind === "number" ? "number" : field.kind === "date" ? "datetime-local" : "text"}
                    step={field.key === "cpuPercent" || field.key === "costUsd" ? "any" : undefined}
                    value={String(values[field.key] ?? "")}
                    required={field.required}
                    placeholder={field.placeholder}
                    onChange={(event) => setValues({...values, [field.key]: event.target.value})}
                  />
                )}
              </label>
            ))}
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="modal-actions">
            <button className="button secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button primary card-3d" type="submit">{record ? "Save changes" : "Create record"}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

function NotificationDrawer({
  open,
  onClose,
  approvals,
  toolCalls,
  invitations,
  tenants,
  onDecisionApproval,
  onDecisionToolCall,
  onDecisionInvitation,
}: {
  open: boolean
  onClose: () => void
  approvals: DashboardRecord[]
  toolCalls: DashboardRecord[]
  invitations: DashboardRecord[]
  tenants: Tenant[]
  onDecisionApproval: (record: DashboardRecord, status: "APPROVED" | "REJECTED", note?: string) => void
  onDecisionToolCall: (record: DashboardRecord, status: "SUCCEEDED" | "DENIED") => void
  onDecisionInvitation: (record: DashboardRecord, status: "ACCEPTED" | "REVOKED") => void
}) {
  const [tab, setTab] = useState<"pending" | "history">("pending")
  const [notes, setNotes] = useState<Record<string, string>>({})

  const tenantName = (id: unknown) => tenants.find((t) => t.id === id)?.name ?? String(id ?? "Workspace")

  const pendingApprovals = approvals.filter((a) => a.status === "PENDING")
  const pendingTools = toolCalls.filter((t) => t.status === "PENDING")
  const pendingInvites = invitations.filter((i) => i.status === "PENDING")

  const decidedApprovals = approvals.filter((a) => a.status !== "PENDING")
  const decidedTools = toolCalls.filter((t) => t.status !== "PENDING" && t.approvedById)

  const totalPending = pendingApprovals.length + pendingTools.length + pendingInvites.length

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      style={{
        justifyContent: "flex-end",
        alignItems: "stretch",
        opacity: open ? 1 : 0,
        visibility: open ? "visible" : "hidden",
        transition: "opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
        pointerEvents: open ? "auto" : "none",
        zIndex: 1000,
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="modal card-3d"
        role="dialog"
        aria-modal="true"
        aria-label="Notifications & Approvals"
        style={{
          width: "min(480px, 100vw)",
          maxWidth: "100%",
          height: "100vh",
          margin: 0,
          borderRadius: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          transform: open ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)",
          transition: "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
          willChange: "transform",
        }}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">INBOX & GOVERNANCE</span>
            <h2>Notifications ({totalPending})</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close notifications">×</button>
        </div>

        <div style={{display: "flex", gap: "8px", marginBottom: "16px"}}>
          <button
            type="button"
            className={`button compact card-3d ${tab === "pending" ? "primary" : "secondary"}`}
            onClick={() => setTab("pending")}
          >
            Pending ({totalPending})
          </button>
          <button
            type="button"
            className={`button compact card-3d ${tab === "history" ? "primary" : "secondary"}`}
            onClick={() => setTab("history")}
          >
            Decided ({decidedApprovals.length + decidedTools.length})
          </button>
        </div>

        <div style={{flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "14px", paddingRight: "4px", paddingBottom: "24px"}}>
          {tab === "pending" ? (
            <>
              {totalPending === 0 && (
                <EmptyState title="All caught up" copy="No pending role invitations, workflow approvals, or tool requests."/>
              )}

              {pendingApprovals.map((item) => {
                const id = String(item.id)
                return (
                  <div key={id} className="panel card-3d" style={{padding: "16px"}}>
                    <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px"}}>
                      <span className="eyebrow">{tenantName(item.tenantId)} · APPROVAL REQUEST</span>
                      <Badge value={item.status}/>
                    </div>
                    <strong style={{display: "block", marginBottom: "6px"}}>
                      Requested for: {display(item.requestedFor)}
                    </strong>
                    {item.reason && (
                      <p style={{fontSize: "0.85rem", margin: "4px 0"}}>{display(item.reason)}</p>
                    )}
                    {item.requestedPayload && (
                      <pre style={{fontSize: "0.75rem", padding: "10px", borderRadius: "8px", background: "rgba(0,0,0,0.04)", overflowX: "auto", margin: "8px 0"}}>
                        {display(item.requestedPayload)}
                      </pre>
                    )}
                    <small className="muted" style={{display: "block", marginBottom: "10px"}}>
                      Created {prettyDate(item.createdAt)} {item.expiresAt ? `· Expires ${prettyDate(item.expiresAt)}` : ""}
                    </small>
                    <input
                      type="text"
                      placeholder="Optional decision note…"
                      value={notes[id] ?? ""}
                      onChange={(e) => setNotes({...notes, [id]: e.target.value})}
                      style={{width: "100%", marginBottom: "10px", padding: "8px 10px", fontSize: "0.85rem", borderRadius: "8px", border: "1px solid rgba(0,0,0,0.1)"}}
                    />
                    <div style={{display: "flex", gap: "8px", justifyContent: "flex-end"}}>
                      <button
                        type="button"
                        className="button secondary compact card-3d"
                        onClick={() => onDecisionApproval(item, "REJECTED", notes[id])}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="button primary compact card-3d"
                        onClick={() => onDecisionApproval(item, "APPROVED", notes[id])}
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                )
              })}

              {pendingInvites.map((invite) => (
                <div key={String(invite.id)} className="panel card-3d" style={{padding: "16px"}}>
                  <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px"}}>
                    <span className="eyebrow">{tenantName(invite.tenantId)} · ROLE INVITATION</span>
                    <Badge value={invite.status}/>
                  </div>
                  <strong style={{display: "block", marginBottom: "6px"}}>
                    {display(invite.email)}
                  </strong>
                  <p style={{fontSize: "0.85rem", margin: "4px 0"}}>
                    Requested Role ID: <code>{display(invite.roleId)}</code>
                  </p>
                  <small className="muted" style={{display: "block", marginBottom: "10px"}}>
                    Sent {prettyDate(invite.createdAt)} · Expires {prettyDate(invite.expiresAt)}
                  </small>
                  <div style={{display: "flex", gap: "8px", justifyContent: "flex-end"}}>
                    <button
                      type="button"
                      className="button secondary compact card-3d"
                      onClick={() => onDecisionInvitation(invite, "REVOKED")}
                    >
                      Revoke
                    </button>
                    <button
                      type="button"
                      className="button primary compact card-3d"
                      onClick={() => onDecisionInvitation(invite, "ACCEPTED")}
                    >
                      Accept / Approve
                    </button>
                  </div>
                </div>
              ))}

              {pendingTools.map((call) => (
                <div key={String(call.id)} className="panel card-3d" style={{padding: "16px"}}>
                  <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px"}}>
                    <span className="eyebrow">{tenantName(call.tenantId)} · TOOL EXECUTION</span>
                    <Badge value={call.status}/>
                  </div>
                  <strong style={{display: "block", marginBottom: "6px"}}>Tool: {display(call.toolId)}</strong>
                  <pre style={{fontSize: "0.75rem", padding: "10px", borderRadius: "8px", background: "rgba(0,0,0,0.04)", overflowX: "auto", margin: "8px 0"}}>
                    {display(call.input)}
                  </pre>
                  <small className="muted" style={{display: "block", marginBottom: "10px"}}>
                    Requested {prettyDate(call.createdAt)}
                  </small>
                  <div style={{display: "flex", gap: "8px", justifyContent: "flex-end"}}>
                    <button
                      type="button"
                      className="button secondary compact card-3d"
                      onClick={() => onDecisionToolCall(call, "DENIED")}
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      className="button primary compact card-3d"
                      onClick={() => onDecisionToolCall(call, "SUCCEEDED")}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              {decidedApprovals.length + decidedTools.length === 0 && (
                <EmptyState title="No decision history" copy="Approved or rejected requests will appear here."/>
              )}
              {decidedApprovals.map((item) => (
                <div key={String(item.id)} className="panel card-3d" style={{padding: "14px"}}>
                  <div style={{display: "flex", justifyContent: "space-between", alignItems: "center"}}>
                    <strong>{display(item.requestedFor)}</strong>
                    <Badge value={item.status}/>
                  </div>
                  <small className="muted">
                    {tenantName(item.tenantId)} · Decided {prettyDate(item.decidedAt ?? item.createdAt)}
                  </small>
                  {item.decisionNote && <p style={{fontSize: "0.85rem", marginTop: "6px"}}>Note: {display(item.decisionNote)}</p>}
                </div>
              ))}
              {decidedTools.map((call) => (
                <div key={String(call.id)} className="panel card-3d" style={{padding: "14px"}}>
                  <div style={{display: "flex", justifyContent: "space-between", alignItems: "center"}}>
                    <strong>Tool: {display(call.toolId)}</strong>
                    <Badge value={call.status}/>
                  </div>
                  <small className="muted">
                    {tenantName(call.tenantId)} · Finished {prettyDate(call.finishedAt ?? call.createdAt)}
                  </small>
                </div>
              ))}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

export default function Dashboard() {
  const router = useRouter()
  const routeParams = useParams<{id?: string}>()
  const routeTenantId = routeParams?.id
  const {session, isPreview, isLoading, signOut} = useAuth()
  const {tenantMeta: metaTenant , metadata , allTenants} = useTenantMeta()
  const isTenantDashboard = Boolean(routeTenantId)
  const [activeEntity, setActiveEntity] = useState("overview")

  const {data, resourceErrors, isLoading: isDataLoading} = useOptimizedDashboardData(
    routeTenantId ?? "",
    activeEntity,
    isPreview,
    session?.sessionId
  )

  const [tenantOptions, setTenantOptions] = useState<Tenant[]>([])
  const selectedTenant = routeTenantId ?? ""
  const [activeConversationId, setActiveConversationId] = useState("")
  const [search, setSearch] = useState("")
  const [modal, setModal] = useState<{entity: EntityDefinition; record: DashboardRecord | null} | null>(null)
  const [toast, setToast] = useState("")
  const [previewChatInput, setPreviewChatInput] = useState("")
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  // Populate tenant options from useTenantMeta or fallback directory list
  useEffect(() => {
    if (metaTenant && Array.isArray(metaTenant) && metaTenant.length > 0) {
      setTenantOptions(metaTenant as Tenant[])
    } else if (metaTenant && !Array.isArray(metaTenant)) {
    }
  }, [metaTenant])

  useEffect(() => {
    if (tenantOptions.length > 0) return
    let mounted = true
    async function loadTenantDirectory() {
      try {
           await metadata()
           const tenants = await allTenants()

           console.log("Loaded tenants from directory:", tenants)
        if (!mounted) return
        if (tenants && tenants.length > 0) {
          setTenantOptions(tenants)
        } else if (session?.tenant) {
          setTenantOptions([
            {
              id: session.tenant.id,
              name: session.tenant.name,
              slug: session.tenant.slug,
              industry: session.tenant.industry ?? "saas",
              isActive: session.tenant.isActive ?? true,
              createdAt: session.tenant.createdAt ?? new Date().toISOString(),
              updatedAt: session.tenant.updatedAt ?? new Date().toISOString(),
            },
          ])
        }
      } catch (error) {
        if (!mounted) return
        console.error("Error loading tenant directory:", error)
      }
    }
    void loadTenantDirectory()
    return () => {
      mounted = false
    }
  }, [session, tenantOptions.length])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(""), 3000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const tenant = useMemo(() => {
    return (
      tenantOptions.find((row : any) => row.tenant?.id === selectedTenant) ??
      tenantOptions[0] ??
      (data.tenants ?? []).find((row : any) => row.tenant?.id === selectedTenant) ??
      (session?.tenant?.id === selectedTenant ? session.tenant : null)
    )
  }, [tenantOptions, data.tenants, selectedTenant, session?.tenant])

  const active = entities.find((entity) => entity.key === activeEntity)
  const pageTitle = active?.label ?? ({
    overview: "Overview",
    users: "Users & Team",
    tenants: "Tenants Management",
    playground: "Agent chat",
    "agent-config": "Agent builder",
  } as Record<string, string>)[activeEntity] ?? "Workspace"

  const tenantUsers = data.users ?? []
  const activeUserCount = tenantUsers.filter((row) => Boolean(row.isActive)).length

  const visibleRows = useMemo(() => {
    if (!active) return []
    const rawRows = data[active.key] ?? []
    return rawRows.filter((row) => {
      if (selectedTenant && selectedTenant !== "all" && active.tenantScoped && rowTenantId(active.key, row, data) !== selectedTenant) {
        return false
      }
      const query = search.trim().toLowerCase()
      return !query || Object.values(row).some((value) => display(value).toLowerCase().includes(query))
    })
  }, [active, data, search, selectedTenant])

  function notify(message: string) {
    setToast(message)
  }

  function handleTenantChange(nextTenantId: string) {
    if (!nextTenantId || nextTenantId === selectedTenant) return
    router.push(`/v1/a/dashboard/tenant/${encodeURIComponent(nextTenantId)}`)
  }

  async function saveRecord(values: DashboardRecord) {
    if (!modal) return
    const entity = modal.entity
    const existing = modal.record
    try {
      if (isPreview) {
        const record = {
          ...values,
          id: existing?.id ?? `preview_${entity.key}_${Date.now()}`,
        }
        updatePreviewData((current) => ({
          ...current,
          [entity.key]: existing
            ? (current[entity.key] ?? []).map((row) => row.id === existing.id ? record : row)
            : [record, ...(current[entity.key] ?? [])],
        }))
        setModal(null)
        notify(`${entity.singular} ${existing ? "updated" : "created"} in preview`)
        return
      }
      await updateResource(entity.key, String(existing?.id ?? ""), values)
      setModal(null)
      notify(`${entity.singular} ${existing ? "updated" : "created"}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : `Could not save ${entity.singular.toLowerCase()}`)
    }
  }

  async function deleteRecord(entity: EntityDefinition, record: DashboardRecord) {
    if (!window.confirm(`Delete this ${entity.singular.toLowerCase()}?`)) return
    if (isPreview) {
      updatePreviewData((current) => ({
        ...current,
        [entity.key]: (current[entity.key] ?? []).filter((row) => row.id !== record.id),
      }))
    } else {
      try {
        await deleteResource(entity.key, String(record.id))
      } catch (error) {
        notify(error instanceof Error ? error.message : `Could not delete ${entity.singular.toLowerCase()}`)
        return
      }
    }
    notify(`${entity.singular} deleted${isPreview ? " from preview" : ""}`)
  }

  async function handleApprovalDecision(record: DashboardRecord, status: "APPROVED" | "REJECTED", decisionNote?: string) {
    const patch = {
      status,
      decisionNote: decisionNote?.trim() || null,
      decidedById: session?.user?.id ?? null,
      decidedAt: new Date().toISOString(),
    }
    if (isPreview) {
      updatePreviewData((current) => ({
        ...current,
        approvals: (current.approvals ?? []).map((row) => (row.id === record.id ? {...row, ...patch} : row)),
      }))
      notify(`Request ${status.toLowerCase()} in preview`)
      return
    }
    try {
      await updateResource("approvals", String(record.id), patch)
      notify(`Approval request ${status.toLowerCase()}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update approval request")
    }
  }

  async function handleInvitationDecision(record: DashboardRecord, status: "ACCEPTED" | "REVOKED") {
    const now = new Date().toISOString()
    const patch =
      status === "ACCEPTED"
        ? {status, acceptedById: session?.user?.id ?? null, acceptedAt: now}
        : {status, revokedAt: now}

    if (isPreview) {
      updatePreviewData((current) => ({
        ...current,
        invitations: (current.invitations ?? []).map((row) => (row.id === record.id ? {...row, ...patch} : row)),
      }))
      notify(`Invitation ${status.toLowerCase()} in preview`)
      return
    }
    try {
      await updateResource("invitations", String(record.id), patch)
      notify(`Invitation ${status.toLowerCase()}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update invitation")
    }
  }

  async function handleToolCallDecision(record: DashboardRecord, status: "SUCCEEDED" | "DENIED") {
    const patch = {
      status,
      approvedById: status === "SUCCEEDED" ? session?.user?.id ?? null : null,
      denyReason: status === "DENIED" ? "Denied by workspace administrator." : null,
      output: status === "SUCCEEDED" ? {approved: true, executedAt: new Date().toISOString()} : null,
      latencyMs: 0,
      finishedAt: new Date().toISOString(),
    }
    if (isPreview) {
      updatePreviewData((current) => ({
        ...current,
        toolCalls: (current.toolCalls ?? []).map((call) => (call.id === record.id ? {...call, ...patch} : call)),
      }))
      notify(`Tool call ${status === "SUCCEEDED" ? "approved" : "denied"} in preview`)
      return
    }
    try {
      await updateResource("toolCalls", String(record.id), patch)
      notify(`Tool call ${status === "SUCCEEDED" ? "approved" : "denied"}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update tool call")
    }
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], {type: "application/json"})
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = isPreview ? "forgeops-preview-data.json" : "fde-dashboard-data.json"
    anchor.click()
    URL.revokeObjectURL(url)
    notify("Data exported")
  }

  const auditEvents = useMemo(
    () => [...(data.auditLogs ?? [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5),
    [data.auditLogs]
  )
  const tenantRuns = data.agentRuns ?? []
  const tenantDocs = data.documents ?? []
  const tenantAgents = data.agents ?? []

  const pendingCalls = useMemo(() => (data.toolCalls ?? []).filter((row) => row.status === "PENDING"), [data.toolCalls])
  const pendingApprovals = useMemo(() => (data.approvals ?? []).filter((row) => row.status === "PENDING"), [data.approvals])
  const pendingInvitations = useMemo(() => (data.invitations ?? []).filter((row) => row.status === "PENDING"), [data.invitations])
  const totalNotificationCount = pendingCalls.length + pendingApprovals.length + pendingInvitations.length

  const groups = groupNames.map((group) => ({group, items: entities.filter((entity) => entity.group === group)}))
  const chatConversations = data.conversations ?? []
  const selectedConversation = chatConversations.find((conversation) => conversation.id === activeConversationId) ?? chatConversations[0]
  const chatMessages = selectedConversation
    ? (data.messages ?? [])
        .filter((message) => message.conversationId === selectedConversation.id)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    : []

    console.log("tenantOptions:", tenantOptions)
  function submitPreviewChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = previewChatInput.trim()
    if (!isPreview || !content || !selectedConversation) return
    const response = "Preview response: I can help look up orders, track shipments, and answer questions from the knowledge base."
    const createdAt = new Date().toISOString()
    const messageId = `preview_message_${Date.now()}`
    updatePreviewData((current) => ({
      ...current,
      messages: [
        ...(current.messages ?? []),
        {id: `${messageId}_user`, tenantId: session?.tenant?.id ?? "preview_tenant_01", conversationId: String(selectedConversation.id), role: "USER", content, toolCallId: null, createdAt},
        {id: `${messageId}_assistant`, tenantId: session?.tenant?.id ?? "preview_tenant_01", conversationId: String(selectedConversation.id), role: "ASSISTANT", content: response, toolCallId: null, createdAt: new Date(Date.now() + 1).toISOString()},
      ],
    }))
    setPreviewChatInput("")
  }

  if (isLoading) {
    return <main className="login-screen"><section className="login-card"><div className="login-brand"><span className="brand-mark">F</span><span className="brand-copy"><strong>ForgeOps</strong><small>CONTROL PLANE</small></span></div><p className="login-intro">Restoring your session…</p></section></main>
  }

  if (!session?.accessToken) {
    return null
  }

  function handleSignOut() {
    void signOut().then(() => notify("Signed out")).catch((error: unknown) => {
      notify(error instanceof Error ? error.message : "Could not sign out")
    })
  }

  const userEntityDefinition = entities.find((e) => e.key === "users")

  return (
    <div className="app-shell" style={{padding: "24px", background: "#f8fafc", gap: "24px"}}>
      <aside className="sidebar card-3d" style={{borderRadius: "16px", boxShadow: "0 10px 30px rgba(0,0,0,0.06)", padding: "20px", display: "flex", flexDirection: "column"}}>
        <div className="brand" style={{marginBottom: "24px"}}>
          <span className="brand-mark">F</span>
          <span className="brand-copy"><strong>ForgeOps</strong><small>CONTROL PLANE</small></span>
        </div>
        <div className="workspace-label">{isTenantDashboard ? "TENANT WORKSPACE" : "PLATFORM"}</div>
        <button className={`nav-item card-3d ${activeEntity === "overview" ? "selected" : ""}`} onClick={() => setActiveEntity("overview")}>
          <Icon name="Overview"/> <span>Overview</span>
        </button>
        {isTenantDashboard ? (
          <>
            <button className="nav-item card-3d" onClick={() => router.push("/dashboard")}>
              <span className="nav-dot"/> <span>← All tenants</span>
            </button>
            <button className={`nav-item card-3d ${activeEntity === "tenants" ? "selected" : ""}`} onClick={() => setActiveEntity("tenants")}>
              <Icon name="Tenants"/> <span>Tenant Management</span>
            </button>
            <button className={`nav-item card-3d ${activeEntity === "users" ? "selected" : ""}`} onClick={() => setActiveEntity("users")}>
              <Icon name="Users"/> <span>Users & Team</span>
              {tenantUsers.length > 0 && <span className="nav-count">{tenantUsers.length}</span>}
            </button>
            <button className={`nav-item card-3d ${activeEntity === "playground" ? "selected" : ""}`} onClick={() => setActiveEntity("playground")}>
              <span className="nav-dot"/> <span>Agent chat</span>
            </button>
            <button className={`nav-item card-3d ${activeEntity === "agent-config" ? "selected" : ""}`} onClick={() => setActiveEntity("agent-config")}>
              <span className="nav-dot"/> <span>Agent builder</span>
            </button>
            {groups.map(({group, items}) => (
              <div className="nav-group" key={group}>
                <div className="nav-group-label"><Icon name={group}/>{group}</div>
                {items.filter((entity) => entity.key !== "users").map((entity) => (
                  <button key={entity.key} className={`nav-item card-3d ${activeEntity === entity.key ? "selected" : ""}`} onClick={() => {setActiveEntity(entity.key); setSearch("")}}>
                    <span className="nav-dot"/> <span>{entity.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </>
        ) : (
          <>
            <button className={`nav-item card-3d ${activeEntity === "tenants" ? "selected" : ""}`} onClick={() => setActiveEntity("tenants")}>
              <Icon name="Tenants"/> <span>Tenants Directory</span>
            </button>
            <button className="nav-item card-3d" onClick={() => setNotificationsOpen(true)}>
              <span className="nav-dot"/> <span>Approvals & Requests</span>
              {totalNotificationCount > 0 && <span className="nav-count">{totalNotificationCount}</span>}
            </button>
          </>
        )}
        <div className="sidebar-footer" style={{marginTop: "auto"}}>
          <button className="avatar profile-button card-3d" onClick={handleSignOut} aria-label="Sign out">{session.user.email.slice(0, 2).toUpperCase()}</button>
          <span className="profile-copy"><strong>{session.user.email}</strong><small>{session.user.role}</small></span>
          <button className="profile-menu card-3d" onClick={handleSignOut} aria-label="Sign out">↗</button>
        </div>
      </aside>

      <main className="main-area card-3d" style={{borderRadius: "16px", boxShadow: "0 10px 30px rgba(0,0,0,0.06)", overflow: "hidden", display: "flex", flexDirection: "column"}}>
        <header className="topbar" style={{padding: "16px 24px", borderBottom: "1px solid rgba(0,0,0,0.05)"}}>
          <div className="breadcrumbs"><span>{isTenantDashboard ? "Platform" : "ForgeOps"}</span><b>/</b><strong>{isTenantDashboard ? pageTitle : "Overview"}</strong></div>
          <div className="top-actions">
            {isTenantDashboard ? (
              <label className="tenant-select card-3d">
                <span className="tenant-dot"/>
                <select aria-label="Tenant" value={selectedTenant} onChange={(event) => handleTenantChange(event.target.value)}>
                  {tenantOptions.map((item: any) => <option key={item.tenant?.id} value={item.tenant?.id}>{item.tenant?.name}</option>)}
                </select>
                <span className="chevron">⌄</span>
              </label>
            ) : <span className="api-pill">ALL TENANTS</span>}
            <span className={`api-pill ${isPreview ? "preview-pill" : ""}`}><i/> {isPreview ? "SYNTHETIC PREVIEW" : "LIVE API"}</span>
            <button
              className="icon-button notification card-3d"
              aria-label="Notifications"
              onClick={() => setNotificationsOpen(true)}
              style={{position: "relative"}}
            >
              ♧
              {totalNotificationCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: "-4px",
                    right: "-4px",
                    background: "#e11d48",
                    color: "#fff",
                    borderRadius: "999px",
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    padding: "1px 5px",
                    lineHeight: 1.2,
                  }}
                >
                  {totalNotificationCount}
                </span>
              )}
            </button>
            <span className="avatar top-avatar card-3d">{session.user.email.slice(0, 2).toUpperCase()}</span>
          </div>
        </header>

        <div className="page-wrap" style={{padding: "24px", flex: 1, overflowY: "auto"}}>
          {!isTenantDashboard && activeEntity !== "tenants" ? (
            <section className="overview-page">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">FORGEOPS / PLATFORM</div>
                  <h1>Welcome, {session.user.email.split("@")[0]} <span className="wave">✳</span></h1>
                  <p>Generic platform overview across your workspaces, members, and pending governance approvals.</p>
                </div>
              </div>

              <div className="metric-grid">
                <SpeedometerMetric label="Total tenants" value={metaTenant?.tenantCount} detail="Workspaces linked to your account" icon="⌂" color="violet" isLoading={isDataLoading || metaTenant == null}/>
                <SpeedometerMetric label="Active tenants" value={metaTenant?.activeTenants} detail="Tenants with ACTIVE status" icon="✓" color="blue" isLoading={isDataLoading || metaTenant == null}/>
                <SpeedometerMetric label="Pending approvals" value={metaTenant?.pendingApprovals} detail="Workflow & tool requests awaiting review" icon="◷" color="rose" isLoading={isDataLoading || metaTenant == null}/>
                <SpeedometerMetric label="Role invitations" value={metaTenant?.invitations} detail="Pending workspace member invites" icon="♙" color="amber" isLoading={isDataLoading || metaTenant == null}/>
              </div>

              <div className="overview-grid">
                <section className="panel card-3d" id="tenant-directory" style={{padding: "20px"}}>
                  <div className="panel-heading">
                    <div><h2>Your tenants</h2><p>Select a tenant to inspect its users, agents, and operations</p></div>
                  </div>
                  {tenantOptions.length ? (
                    <div className="quick-actions" style={{marginTop: "12px"}}>
                      {tenantOptions.map((item : any) => (
                        <button className="quick-action card-3d" key={item.tenant?.id} onClick={() => handleTenantChange(item.tenant?.id)}>
                          <span className="quick-icon">⌂</span>
                          <span>
                            <strong>{item.tenant?.name}</strong>
                            <small>{item.tenant?.industry || "Workspace"} · Slug: {item.tenant?.slug} · Created {prettyDate(item.tenant?.createdAt)}</small>
                          </span>
                          <Badge value={item.tenant?.status ? "ACTIVE" : "SUSPENDED"}/>
                          <span className="quick-arrow">↗</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title="No tenants available" copy="A tenant will appear here once one has been created or assigned to your account."/>
                  )}
                </section>

                <section className="panel card-3d" style={{padding: "20px"}}>
                  <div className="panel-heading">
                    <div><h2>Pending requests & roles</h2><p>Recent approval requests and role invitations</p></div>
                    <button className="text-button" onClick={() => setNotificationsOpen(true)}>Open inbox →</button>
                  </div>
                  <div className="activity-list" style={{marginTop: "12px"}}>
                    {pendingApprovals.slice(0, 3).map((req) => (
                      <div className="activity-row card-3d" key={String(req.id)}>
                        <span className="activity-icon amber">◷</span>
                        <div className="activity-copy">
                          <strong>{display(req.requestedFor)}</strong>
                          <span>{display(req.reason ?? "Approval required")}</span>
                        </div>
                        <button className="button primary compact card-3d" onClick={() => setNotificationsOpen(true)}>Review</button>
                      </div>
                    ))}
                    {pendingInvitations.slice(0, 3).map((inv) => (
                      <div className="activity-row card-3d" key={String(inv.id)}>
                        <span className="activity-icon blue">♙</span>
                        <div className="activity-copy">
                          <strong>Invite: {display(inv.email)}</strong>
                          <span>Role ID: {display(inv.roleId)}</span>
                        </div>
                        <button className="button secondary compact card-3d" onClick={() => setNotificationsOpen(true)}>Review</button>
                      </div>
                    ))}
                    {pendingApprovals.length === 0 && pendingInvitations.length === 0 && (
                      <EmptyState title="No pending role or approval requests" copy="Incoming requests will appear here for administrator review."/>
                    )}
                  </div>
                </section>
              </div>

              <div className="bottom-note card-3d" style={{marginTop: "24px", padding: "16px 20px"}}><span className="note-spark">✳</span><span><strong>One control plane.</strong> Separate, focused workspaces for every tenant.</span></div>
            </section>
          ) : activeEntity === "overview" && isTenantDashboard ? (
            <section className="overview-page">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">CONTROL PLANE / OVERVIEW</div>
                  <h1>Welcome, {session.user.email.split("@")[0]} <span className="wave">✳</span></h1>
                  <p>{isPreview ? "Synthetic sample workspace for" : "Live overview for"} {display(tenant?.name)}.</p>
                </div>
              </div>

              <div className={`api-banner card-3d ${isPreview ? "preview-banner" : ""}`}>
                <span className="banner-icon">{isPreview ? "◈" : "↗"}</span>
                <div><strong>{isPreview ? "Interactive preview · synthetic data" : "Cloud API connection"}</strong><p>{isPreview ? "Sample records are held in memory only. No API requests or persistent writes are made." : isDataLoading ? "Loading overview summary…" : Object.keys(resourceErrors).length ? `${Object.keys(resourceErrors).length} resource endpoints are unavailable.` : "Overview summary loaded on demand."}</p></div>
                <button className="card-3d" onClick={exportData}>Export data <Icon name="Export"/></button>
              </div>

              <div className="overview-grid">
                <section className="panel card-3d activity-panel" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest events across your workspace</p></div><button className="text-button" onClick={() => setActiveEntity("auditLogs")}>View audit log <span>→</span></button></div>
                  <div className="activity-list" style={{marginTop: "12px"}}>
                    {auditEvents.length ? auditEvents.map((event) => (
                      <div className="activity-row card-3d" key={String(event.id)}>
                        <span className={`activity-icon ${String(event.action).includes("failed") ? "rose" : String(event.action).includes("approval") ? "amber" : "blue"}`}>{String(event.action).includes("failed") ? "!" : String(event.action).includes("approval") ? "◷" : "↗"}</span>
                        <div className="activity-copy"><strong>{String(event.action).replaceAll(".", " ")}</strong><span>{String(event.entityType ?? "Workspace")} · {display(event.entityId)}</span></div>
                        <time>{prettyDate(event.createdAt)}</time>
                      </div>
                    )) : <EmptyState title="No activity yet" copy="Events will appear here when audit logs are fetched."/>}
                  </div>
                </section>
                <section className="panel card-3d system-panel" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>System status</h2><p>Latest health by service</p></div><span className="status-live"><i/> Unverified</span></div>
                  <div className="status-list" style={{marginTop: "12px"}}>
                    <StatusRow label="API gateway" status={isPreview ? "Sample" : "Unknown"} detail={isPreview ? "Synthetic health status · not connected" : "Health API is not connected"}/>
                    <StatusRow label="Agent runtime" status={isPreview ? "Operational" : "Unknown"} detail={`${tenantRuns.filter((row) => row.status === "RUNNING").length} active runs`}/>
                    <StatusRow label="Document pipeline" status={isPreview ? "Operational" : "Unknown"} detail={`${tenantDocs.filter((row) => row.status === "PROCESSING").length} processing`}/>
                    <StatusRow label="Edge connectors" status={isPreview ? "Operational" : "Unknown"} detail={`${(data.connectors ?? []).length} registered`}/>
                  </div>
                  <div className="system-footer" style={{marginTop: "16px"}}><span>Last checked just now</span><button className="text-button" onClick={() => setActiveEntity("connectors")}>View connectors →</button></div>
                </section>
              </div>

              {(pendingCalls.length > 0 || pendingApprovals.length > 0) && (
                <section className="panel card-3d approval-panel" style={{padding: "20px", marginTop: "24px"}}>
                  <div className="panel-heading">
                    <div><h2>Approval queue</h2><p>Review pending tool executions and workflow/role approval requests.</p></div>
                    <Badge value={`${pendingCalls.length + pendingApprovals.length} PENDING`}/>
                  </div>
                  <div className="approval-list" style={{marginTop: "12px"}}>
                    {pendingApprovals.map((req) => (
                      <div className="approval-row card-3d" key={String(req.id)}>
                        <span className="metric-icon amber">◷</span>
                        <div className="approval-copy">
                          <strong>{display(req.requestedFor)}</strong>
                          <small>{display(req.reason ?? req.requestedPayload)} · requested {prettyDate(req.createdAt)}</small>
                        </div>
                        <button className="button secondary compact card-3d" onClick={() => handleApprovalDecision(req, "REJECTED")}>Reject</button>
                        <button className="button primary compact card-3d" onClick={() => handleApprovalDecision(req, "APPROVED")}>Approve</button>
                      </div>
                    ))}
                    {pendingCalls.map((call) => {
                      const tool = (data.tools ?? []).find((item) => item.id === call.toolId)
                      return (
                        <div className="approval-row card-3d" key={String(call.id)}>
                          <span className="metric-icon amber">◷</span>
                          <div className="approval-copy"><strong>{display(tool?.name ?? call.toolId)}</strong><small>{display(call.input)} · requested {prettyDate(call.createdAt)}</small></div>
                          <button className="button secondary compact card-3d" onClick={() => handleToolCallDecision(call, "DENIED")}>Deny</button>
                          <button className="button primary compact card-3d" onClick={() => handleToolCallDecision(call, "SUCCEEDED")}>Approve</button>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              <div className="lower-grid" style={{marginTop: "24px"}}>
                <section className="panel card-3d usage-panel" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>Agent activity</h2><p>Runs and outcomes in this workspace</p></div><button className="text-button" onClick={() => setActiveEntity("agentRuns")}>All runs →</button></div>
                  <div className="chart-legend"><span>Successful</span><span>Failed</span><strong>{tenantRuns.length} total runs</strong></div>
                  <div className="activity-list" style={{marginTop: "12px"}}>
                    <StatusRow label="Successful" status={isPreview ? "Sample" : "Live data"} detail={String(tenantRuns.filter((row) => row.status === "SUCCEEDED").length)}/>
                    <StatusRow label="Failed" status={isPreview ? "Sample" : "Live data"} detail={String(tenantRuns.filter((row) => row.status === "FAILED").length)}/>
                    <StatusRow label="Running" status={isPreview ? "Sample" : "Live data"} detail={String(tenantRuns.filter((row) => row.status === "RUNNING").length)}/>
                  </div>
                </section>
                <section className="panel card-3d quick-panel" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>Quick actions</h2><p>Jump into common tasks</p></div></div>
                  <div className="quick-actions" style={{marginTop: "12px"}}>
                    <QuickAction label="Invite a team member" detail="Manage workspace access" icon="♙" onClick={() => setActiveEntity("users")}/>
                    <QuickAction label="Connect a data source" detail="Configure integrations" icon="⌁" onClick={() => setActiveEntity("integrations")}/>
                    <QuickAction label="Review approvals" detail={`${totalNotificationCount} waiting for review`} icon="◷" onClick={() => setNotificationsOpen(true)}/>
                    <QuickAction label="Upload knowledge" detail="Manage documents" icon="▤" onClick={() => setActiveEntity("documents")}/>
                  </div>
                </section>
              </div>

              <div className="bottom-note card-3d" style={{marginTop: "24px", padding: "16px 20px"}}><span className="note-spark">✳</span><span><strong>Built for teams that ship.</strong> Your AI operations, all in one place.</span><button onClick={() => router.push("/dashboard")}>All tenants →</button></div>
            </section>
          ) : activeEntity === "tenants" ? (
            <section className="records-page">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">CONTROL PLANE / TENANTS DIRECTORY</div>
                  <h1>Tenants Management</h1>
                  <p>Browse all registered tenant workspaces, inspect active instances, and switch context.</p>
                </div>
                <button className="button primary card-3d" onClick={() => notify("Tenant creation wizard is ready")}>
                  <Icon name="Plus"/> New Tenant
                </button>
              </div>
              <div className="records-toolbar" style={{margin: "20px 0"}}>
                <label className="search-box card-3d"><Icon name="Search"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tenants by name or slug…"/><kbd>⌘ K</kbd></label>
                <div className="toolbar-right"><span className="result-count">{tenantOptions.length} workspaces</span><button className="button secondary compact card-3d" onClick={exportData}><Icon name="Export"/> Export</button></div>
              </div>
              <section className="panel card-3d table-panel" style={{padding: "20px"}}>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Tenant Name</th>
                        <th>Slug</th>
                        <th>Industry</th>
                        <th>Status</th>
                        <th>Created At</th>
                        <th className="action-heading">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tenantOptions.filter((t : any) => {
                        const query = search.trim().toLowerCase()
                        return !query || Object.values(t).some((v) => display(v).toLowerCase().includes(query))
                      }).map((t : any) => (
                        <tr key={t.tenant?.id}>
                          <td className="cell-primary"><strong>{t.tenant?.name}</strong></td>
                          <td><code>{t.tenant?.slug}</code></td>
                          <td>{t.tenant?.industry || "General"}</td>
                          <td><Badge value={t.tenant?.status ? "ACTIVE" : "SUSPENDED"}/></td>
                          <td>{prettyDate(t.tenant?.createdAt)}</td>
                          <td className="row-actions">
                            <button className="button primary compact card-3d" onClick={() => handleTenantChange(t.tenant?.id)}>
                              Open workspace ↗
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!tenantOptions.length && <EmptyState title="No tenants found" copy="No tenant records were returned by the API."/>}
                </div>
              </section>
            </section>
          ) : activeEntity === "users" ? (
            <section className="records-page">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">WORKSPACE / USERS & TEAM</div>
                  <h1>Users & Team</h1>
                  <p>Manage members and platform permissions assigned to this tenant workspace.</p>
                </div>
                {userEntityDefinition && (
                  <button className="button primary card-3d" onClick={() => setModal({entity: userEntityDefinition, record: null})}>
                    <Icon name="Plus"/> Add user
                  </button>
                )}
              </div>
              <div className="records-toolbar" style={{margin: "20px 0"}}>
                <label className="search-box card-3d"><Icon name="Search"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search users by email or role…"/><kbd>⌘ K</kbd></label>
                <div className="toolbar-right"><span className="result-count">{tenantUsers.length} total users</span><button className="button secondary compact card-3d" onClick={exportData}><Icon name="Export"/> Export</button></div>
              </div>
              <section className="panel card-3d table-panel" style={{padding: "20px"}}>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Display Name</th>
                        <th>Platform Role</th>
                        <th>Status</th>
                        <th>Last Login</th>
                        <th className="action-heading"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {tenantUsers.filter((u) => {
                        const query = search.trim().toLowerCase()
                        return !query || Object.values(u).some((v) => display(v).toLowerCase().includes(query))
                      }).map((user) => (
                        <tr key={String(user.id)}>
                          <td className="cell-primary"><strong>{String(user.email)}</strong></td>
                          <td>{display(user.displayName)}</td>
                          <td><Badge value={user.platformRole ?? "USER"}/></td>
                          <td><Badge value={user.isActive ? "ACTIVE" : "SUSPENDED"}/></td>
                          <td>{prettyDate(user.lastLoginAt)}</td>
                          <td className="row-actions">
                            {userEntityDefinition && (
                              <>
                                <button className="icon-button card-3d row-edit" aria-label="Edit user" onClick={() => setModal({entity: userEntityDefinition, record: user})}>↗</button>
                                <button className="icon-button card-3d row-delete" aria-label="Delete user" onClick={() => deleteRecord(userEntityDefinition, user)}>×</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!tenantUsers.length && <EmptyState title={isDataLoading ? "Loading users…" : "No users found"} copy={resourceErrors.users ?? "No users are currently registered under this tenant workspace."}/>}
                </div>
              </section>
            </section>
          ) : activeEntity === "playground" ? (
            <section className="records-page">
              <div className="page-heading">
                <div><div className="eyebrow">AGENT / PLAYGROUND</div><h1>Agent chat</h1><p>{isPreview ? "Explore seeded conversation flows and synthetic agent responses." : "Conversation data is loaded on demand from the Cloud API."}</p></div>
                <span className={`api-pill ${isPreview ? "preview-pill" : ""}`}><i/> {isPreview ? "SYNTHETIC PREVIEW" : "LIVE API"}</span>
              </div>
              <div className="chat-layout" style={{marginTop: "20px"}}>
                <aside className="panel card-3d conversation-panel" style={{padding: "16px"}}>
                  <div className="conversation-heading"><div><h2>Conversations</h2><p>{chatConversations.length} conversations</p></div></div>
                  {chatConversations.map((conversation) => (
                    <button key={String(conversation.id)} className={`conversation-item card-3d ${selectedConversation?.id === conversation.id ? "active" : ""}`} onClick={() => setActiveConversationId(String(conversation.id))}>
                      <span className="conversation-avatar">✳</span><span className="conversation-copy"><strong>{display(conversation.title)}</strong><small>{prettyDate(conversation.updatedAt)}</small></span>
                    </button>
                  ))}
                  {!chatConversations.length && <EmptyState title="No conversations" copy={resourceErrors.conversations ?? "No conversation records were returned by the API."}/>}
                </aside>
                <section className="panel card-3d chat-panel" style={{padding: "20px", display: "flex", flexDirection: "column"}}>
                  <div className="chat-head"><span className="agent-avatar">✳</span><span><strong>Agent</strong><small><i/> {display(tenant?.name)}</small></span><button className="text-button" onClick={() => setActiveEntity("agent-config")}>Configure agent →</button></div>
                  {chatMessages.length ? (
                    <div className="chat-messages" style={{flex: 1, overflowY: "auto", margin: "16px 0"}}>
                      {chatMessages.map((message) => (
                        <div key={String(message.id)} className={`chat-message card-3d ${message.role === "USER" ? "user-message" : "assistant-message"}`}>
                          <span className="message-avatar">{message.role === "USER" ? session.user.email.slice(0, 2).toUpperCase() : "✳"}</span>
                          <div><small>{message.role === "USER" ? "You" : "Agent"} · {prettyDate(message.createdAt)}</small><p>{display(message.content)}</p></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="chat-empty" style={{flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center"}}><span className="chat-empty-mark">✳</span><h2>No messages</h2><p>Select a conversation or start an agent run via the Cloud API.</p></div>
                  )}
                  {isPreview ? (
                    <form className="chat-composer card-3d" onSubmit={submitPreviewChat} style={{marginTop: "auto"}}>
                      <textarea aria-label="Preview message" placeholder="Try “Track order NS-48291” or ask about refunds…" rows={2} value={previewChatInput} onChange={(event) => setPreviewChatInput(event.target.value)}/>
                      <div><span>Sample response only · no API calls</span><button className="button primary card-3d" type="submit" disabled={!previewChatInput.trim()}>Send <span>↑</span></button></div>
                    </form>
                  ) : (
                    <div className="chat-composer card-3d"><textarea placeholder="Chat API endpoint not available" rows={2} disabled/><div><span>Cloud agent endpoint required</span><button className="button primary card-3d" type="button" disabled>Send <span>↑</span></button></div></div>
                  )}
                </section>
              </div>
            </section>
          ) : activeEntity === "agent-config" ? (
            <section className="records-page">
              <div className="page-heading">
                <div><div className="eyebrow">AGENT / CONFIGURATION</div><h1>Agent builder</h1><p>Manage tenant agents and published versions.</p></div>
                <span className={`api-pill ${isPreview ? "preview-pill" : ""}`}><i/> {isPreview ? "SAMPLE PROFILE" : "LIVE API"}</span>
              </div>
              <div className="agent-builder-grid" style={{marginTop: "20px"}}>
                <section className="panel card-3d builder-panel" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>Configured agents ({tenantAgents.length})</h2><p>Agents bound to tools and knowledge bases in this workspace</p></div></div>
                  {tenantAgents.length ? (
                    <div className="quick-actions" style={{marginTop: "12px"}}>
                      {tenantAgents.map((agent) => (
                        <div className="quick-action card-3d" key={String(agent.id)}>
                          <span className="quick-icon">✳</span>
                          <span>
                            <strong>{display(agent.name)}</strong>
                            <small>{display(agent.description ?? agent.slug)}</small>
                          </span>
                          <Badge value={agent.status}/>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title="No agents created" copy="Create an Agent record to bind tools and knowledge bases."/>
                  )}
                </section>
                <aside className="panel card-3d builder-side" style={{padding: "20px"}}>
                  <div className="panel-heading"><div><h2>Workspace resources</h2><p>Available bindings</p></div></div>
                  <p className="builder-empty" style={{marginTop: "12px"}}>
                    {tenantDocs.filter((d) => d.status === "READY").length} ready knowledge documents ·{" "}
                    {(data.tools ?? []).filter((t) => t.isEnabled).length} enabled tools.
                  </p>
                </aside>
              </div>
            </section>
          ) : active ? (
            <section className="records-page">
              <div className="page-heading">
                <div><div className="eyebrow">{active.group.toUpperCase()} / DATA MANAGEMENT</div><h1>{active.label}</h1><p>{active.description}</p></div>
                <button className="button primary card-3d" onClick={() => setModal({entity: active, record: null})}><Icon name="Plus"/> Add {active.singular.toLowerCase()}</button>
              </div>
              <div className="records-toolbar" style={{margin: "20px 0"}}>
                <label className="search-box card-3d"><Icon name="Search"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${active.label.toLowerCase()}…`}/><kbd>⌘ K</kbd></label>
                <div className="toolbar-right"><span className="result-count">{visibleRows.length} records</span><button className="button secondary compact card-3d" onClick={exportData}><Icon name="Export"/> Export</button></div>
              </div>
              <section className="panel card-3d table-panel" style={{padding: "20px"}}>
                <div className="table-scroll">
                  <table>
                    <thead><tr>{active.columns.map((key) => <th key={key}>{active.fields.find((field) => field.key === key)?.label ?? key}</th>)}<th className="action-heading"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {visibleRows.map((row) => (
                        <tr key={String(row.id)}>
                          {active.columns.map((key) => {
                            const value = row[key]
                            const isState = ["status", "role", "platformRole", "risk", "isActive", "isEnabled", "isPublished", "allowed", "revokedAt"].includes(key)
                            return <td key={key}>{isState ? <Badge value={key === "revokedAt" ? value ? "REVOKED" : "ACTIVE" : value}/> : <span className={key === active.columns[0] ? "cell-primary" : ""} title={display(value)}>{key.toLowerCase().includes("at") ? prettyDate(value) : display(value)}</span>}</td>
                          })}
                          <td className="row-actions">{active.key !== "auditLogs" && <><button className="icon-button card-3d row-edit" aria-label={`Edit ${active.singular}`} onClick={() => setModal({entity: active, record: row})}>↗</button><button className="icon-button card-3d row-delete" aria-label={`Delete ${active.singular}`} onClick={() => deleteRecord(active, row)}>×</button></>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!visibleRows.length && <EmptyState title={resourceErrors[active.key] ? "Could not load records" : isDataLoading ? `Loading ${active.label.toLowerCase()}…` : search ? "No matching records" : `No ${active.label.toLowerCase()} yet`} copy={resourceErrors[active.key] ?? (search ? "Try changing your search." : "No records were returned by the API.")}/>}
                </div>
                <div className="table-footer" style={{marginTop: "16px"}}><span>Showing <strong>{visibleRows.length}</strong> records</span><div><button disabled>← Previous</button><span className="page-number">1</span><button disabled>Next →</button></div></div>
              </section>
              <div className="model-info card-3d" style={{marginTop: "20px", padding: "16px 20px"}}><span className="info-mark">i</span><span>{isPreview ? "Synthetic sample records are editable in memory only and reset when you leave the preview." : active.key === "auditLogs" ? "Audit records are append-only; existing entries cannot be edited or deleted." : `Data is fetched lazily on tab open for ${active.singular}.`}</span><button onClick={() => setActiveEntity("overview")}>Back to overview</button></div>
            </section>
          ) : null}
          <footer className="page-footer" style={{marginTop: "40px", padding: "16px 0", borderTop: "1px solid rgba(0,0,0,0.05)"}}><span>ForgeOps Control Plane</span><div><span><i className={`footer-dot ${isPreview ? "preview-footer-dot" : ""}`}/> {isPreview ? "Synthetic preview · memory only" : "Connected to Cloud API"}</span><span>v0.1.0</span></div></footer>
        </div>
      </main>

      <NotificationDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        approvals={data.approvals ?? []}
        toolCalls={data.toolCalls ?? []}
        invitations={data.invitations ?? []}
        tenants={tenantOptions}
        onDecisionApproval={handleApprovalDecision}
        onDecisionToolCall={handleToolCallDecision}
        onDecisionInvitation={handleInvitationDecision}
      />

      {modal && <Modal entity={modal.entity} record={modal.record} selectedTenant={selectedTenant} onClose={() => setModal(null)} onSave={saveRecord}/>}
      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </div>
  )
}

function StatusRow({label, status, detail}: {label: string; status: string; detail: string}) {
  return <div className="status-row"><span className={`status-indicator ${status === "Operational" ? "good" : "warn"}`}/><span className="status-copy"><strong>{label}</strong><small>{detail}</small></span><Badge value={status}/></div>
}

function QuickAction({label, detail, icon, onClick}: {label: string; detail: string; icon: string; onClick: () => void}) {
  return (
    <button className="quick-action card-3d" onClick={onClick}>
      <span className="quick-icon">{icon}</span>
      <span><strong>{label}</strong><small>{detail}</small></span>
      <span className="quick-arrow">↗</span>
    </button>
  )
}

function EmptyState({title, copy}: {title: string; copy: string}) {
  return <div className="empty-state"><span>⌕</span><strong>{title}</strong><p>{copy}</p></div>
}