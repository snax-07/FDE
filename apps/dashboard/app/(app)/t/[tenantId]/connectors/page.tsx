"use client"

import Link from "next/link"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useConnectors, useCreateConnector } from "@/features/connectors"
import { useSystemHealth } from "@/features/tenant"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, CopyButton, Field, Modal, Pagination, SearchInput, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { number, sum } from "@/lib/format"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { dateTime, timeAgo } from "@/lib/format"

export default function ConnectorsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState("")
  const connectors = useConnectors(tenantId, { page, pageSize: 25, q: q || undefined })
  const health = useSystemHealth(tenantId)
  const create = useCreateConnector(tenantId)

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: "", description: "" })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [issued, setIssued] = useState<{ name: string; token: string; expiresAt: string } | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setFieldErrors({})
    try {
      const result = await create.mutateAsync({ name: form.name.trim(), description: form.description.trim() || undefined })
      setOpen(false)
      setForm({ name: "", description: "" })
      setIssued({ name: result.connector.name, token: result.enrollmentToken, expiresAt: result.enrollmentExpiresAt })
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        title="Connectors"
        description="A connector runs agents on your own hardware. It polls outbound only — no inbound firewall rule is needed."
        actions={can("CONNECTOR_CREATE" as never) ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>New connector</Button> : null}
      />

      {health.data ? (
        <div className="metric-grid" style={{ marginBottom: 14, gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
          {(["ONLINE", "OFFLINE", "PENDING", "REVOKED"] as const).map((s) => (
            <div className="metric-card" key={s} style={{ minHeight: 0, padding: "14px 16px" }}>
              <div className="metric-top">
                <span>{s.toLowerCase()}</span>
                <span className={`metric-icon ${s === "ONLINE" ? "good" : s === "OFFLINE" ? "warn" : s === "REVOKED" ? "bad" : "muted"}`}>
                  <Icon name="connector" size={14} />
                </span>
              </div>
              <div className="metric-value" style={{ fontSize: "var(--t-2xl)", margin: "8px 0 0" }}>
                {number(health.data.connectors[s] ?? 0)}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="records-toolbar">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search connectors by name…" />
        <span className="result-count">
          {connectors.data ? `${number(connectors.data.meta.total)} connector${connectors.data.meta.total === 1 ? "" : "s"}` : ""}
          {health.data && sum(health.data.connectors) > 0 ? "" : ""}
        </span>
      </div>

      <Async query={connectors} skeleton={<section className="panel table-panel"><SkeletonTable rows={5} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="connector"
                title={q ? "No connectors match" : "No connectors yet"}
                description={q ? "Nothing in this workspace matches that search." : "Create one to get an enrollment token, then run the connector on the machine that should execute agents. It polls outbound only."}
                action={can("CONNECTOR_CREATE" as never) && !q ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>New connector</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Connector</th><th scope="col">Status</th><th scope="col">Host</th><th scope="col">Version</th><th scope="col" className="num">Agents</th><th scope="col">Last seen</th></tr></thead>
                  <tbody>
                    {result.data.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="row" style={{ gap: 11 }}>
                            <span className="activity-icon"><Icon name="server" size={15} /></span>
                            <div style={{ minWidth: 0 }}>
                              <div className="cell-primary"><Link href={`/t/${tenantId}/connectors/${c.id}`}>{c.name}</Link></div>
                              <span className="cell-sub">{c.description || c.id.slice(0, 8)}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="row" style={{ gap: 6 }}>
                            <StatusBadge status={c.status} />
                            {c.enrollmentPending ? <Badge tone="warn">awaiting enrollment</Badge> : null}
                          </span>
                        </td>
                        <td className="dim mono">{c.hostname ?? "—"}</td>
                        <td className="dim mono">{c.version ?? "—"}</td>
                        <td className="num">{c.agentCount ?? 0}</td>
                        <td className="dim">{timeAgo(c.lastSeenAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={result.meta} onPage={setPage} />
            </section>
          )
        }
      </Async>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New connector"
        description="One connector record is one machine. You get an enrollment token that the connector exchanges for its identity."
        actions={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={create.isPending} onClick={submit}>Create</Button></>}
      >
        <form onSubmit={submit} noValidate className="stack">
          <Field label="Name" required error={fieldErrors.name}>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={60} placeholder="warehouse-eu-1" autoFocus />
          </Field>
          <Field label="Description" error={fieldErrors.description}>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} placeholder="On-prem box in Rotterdam" />
          </Field>
        </form>
      </Modal>

      <EnrollmentModal issued={issued} onClose={() => setIssued(null)} />
    </div>
  )
}

/**
 * The enrollment token is returned exactly once and only its hash is stored, so
 * this dialog is the single opportunity to copy it. It is deliberately hard to
 * dismiss by accident.
 */
export function EnrollmentModal({ issued, onClose }: { issued: { name: string; token: string; expiresAt: string } | null; onClose: () => void }) {
  const [acknowledged, setAcknowledged] = useState(false)
  if (!issued) return null
  return (
    <Modal
      open
      onClose={() => acknowledged && onClose()}
      wide
      title="Copy the enrollment token now"
      description="This is the only time it is shown. Only its hash is stored, so it cannot be retrieved later."
      actions={<Button variant="primary" icon="check" disabled={!acknowledged} onClick={onClose}>Done</Button>}
    >
      <div className="stack">
        <div className="token-reveal">
          <code>{issued.token}</code>
          <CopyButton value={issued.token} compact />
        </div>
        <div className="notice warn">
          <span className="icon"><Icon name="clock" size={16} /></span>
          <div>Valid until {dateTime(issued.expiresAt)}. Single use — once a machine enrolls with it, it stops working.</div>
        </div>
        <details>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>How to use it</summary>
          <ol className="muted" style={{ paddingLeft: 18, lineHeight: 1.9, fontSize: "var(--t-sm)" }}>
            <li>Generate an Ed25519 keypair on the machine: <code>openssl genpkey -algorithm ed25519 -out connector.key</code></li>
            <li>POST the public key and this token to <code>/api/v1/connector/register</code></li>
            <li>Store the returned <code>connectorId</code> beside the private key</li>
            <li>Start heartbeating — the connector appears as online here within a few seconds</li>
          </ol>
          <p className="dim" style={{ margin: 0, fontSize: "var(--t-sm)" }}>Full protocol in <code>apps/cloud/docs/connector-protocol.md</code>.</p>
        </details>
        <label className="switch-row">
          <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
          I have copied the token somewhere safe
        </label>
      </div>
    </Modal>
  )
}
