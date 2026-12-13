"use client"

import Link from "next/link"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useConnector, useRegenerateEnrollment, useRevokeConnector } from "@/features/connectors"
import { Async, EmptyState } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, KeyValue, Panel, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { EnrollmentModal } from "../page"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { dateTime, duration, timeAgo } from "@/lib/format"

export default function ConnectorPage({ params }: { params: Promise<{ tenantId: string; connectorId: string }> }) {
  const { tenantId, connectorId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const connector = useConnector(tenantId, connectorId)
  const regenerate = useRegenerateEnrollment(tenantId, connectorId)
  const revoke = useRevokeConnector(tenantId, connectorId)

  const [revokeOpen, setRevokeOpen] = useState(false)
  const [issued, setIssued] = useState<{ name: string; token: string; expiresAt: string } | null>(null)

  return (
    <div className="page-wrap">
      <Async query={connector} loadingLabel="Loading connector…">
        {(c) => (
          <>
            <PageHeader
              back={{ href: `/t/${tenantId}/connectors`, label: "All connectors" }}
              eyebrow={c.hostname ? <span className="mono">{c.hostname}</span> : "Edge connector"}
              title={c.name}
              description={c.description ?? undefined}
              actions={
                <>
                  {c.enrollmentPending && can("CONNECTOR_UPDATE" as never) ? (
                    <Button
                      icon="key"
                      loading={regenerate.isPending}
                      onClick={async () => {
                        try {
                          const r = await regenerate.mutateAsync()
                          setIssued({ name: c.name, token: r.enrollmentToken, expiresAt: r.enrollmentExpiresAt })
                        } catch (err) {
                          toast.show(userMessage(err), "error")
                        }
                      }}
                    >
                      New enrollment token
                    </Button>
                  ) : null}
                  {c.status !== "REVOKED" && can("CONNECTOR_REVOKE" as never) ? (
                    <Button variant="danger" icon="shield" onClick={() => setRevokeOpen(true)}>Revoke</Button>
                  ) : null}
                </>
              }
            />

            <div className="row-wrap" style={{ marginBottom: 14 }}>
              <StatusBadge status={c.status} />
              {c.enrollmentPending ? <Badge tone="warn">awaiting enrollment</Badge> : null}
              {c.lastSeenAt ? <span className="dim">last seen {timeAgo(c.lastSeenAt)}</span> : null}
            </div>

            {c.status === "REVOKED" ? (
              <div className="notice bad" style={{ marginBottom: 14 }}>
                <span className="icon"><Icon name="shield" size={17} /></span>
                <div>
                  <strong>Revoked {timeAgo(c.revokedAt)}</strong>
                  Every request from this connector is now rejected, and its runs were failed. Revocation is permanent —
                  enroll a new connector for that machine.
                </div>
              </div>
            ) : c.enrollmentPending ? (
              <div className="notice warn" style={{ marginBottom: 14 }}>
                <span className="icon"><Icon name="clock" size={17} /></span>
                <div>
                  <strong>Not enrolled yet</strong>
                  This record is waiting for a machine to register with its enrollment token
                  {c.enrollmentExpiresAt ? <> (expires {dateTime(c.enrollmentExpiresAt)})</> : null}.
                  The protocol is in <code>apps/cloud/docs/connector-protocol.md</code>.
                </div>
              </div>
            ) : c.status === "OFFLINE" ? (
              <div className="notice warn" style={{ marginBottom: 14 }}>
                <span className="icon"><Icon name="alert" size={17} /></span>
                <div>
                  <strong>Offline</strong>
                  It has stopped heartbeating. Edge agents bound to it cannot accept new runs until it returns.
                </div>
              </div>
            ) : null}

            <div className="detail-grid">
              <Panel title="Identity" icon="shield" description="Reported by the connector when it registered">
                <KeyValue
                  rows={[
                    { k: "Host", v: c.hostname ?? "—" },
                    { k: "OS / arch", v: `${c.os ?? "—"}${c.arch ? ` / ${c.arch}` : ""}` },
                    { k: "Version", v: c.version ?? "—" },
                    { k: "Last IP", v: c.lastIp ?? "—" },
                    { k: "Registered", v: dateTime(c.registeredAt) },
                    { k: "Config version", v: `v${c.configVersion}` },
                    { k: "Key fingerprint", v: <code className="mono">{c.keyFingerprint ?? "—"}</code> },
                    c.capabilities.length > 0
                      ? { k: "Capabilities", v: <span className="row-wrap" style={{ justifyContent: "flex-end" }}>{c.capabilities.map((cap) => <Badge key={cap} tone="muted">{cap}</Badge>)}</span> }
                      : false,
                  ]}
                />
              </Panel>

              <Panel title="Runs executed" icon="runs">
                {Object.keys(c.runCounts).length === 0 ? (
                  <p className="dim">This connector has not executed anything yet.</p>
                ) : (
                  <KeyValue
                    rows={Object.entries(c.runCounts).map(([status, count]) => ({
                      k: <StatusBadge status={status} />,
                      v: <strong>{count}</strong>,
                    }))}
                  />
                )}
              </Panel>
            </div>

            <div style={{ height: 14 }} />
            <Panel title="Agents on this connector" icon="agent" description={`${c.agents.length} assigned`} flush>
              {c.agents.length === 0 ? (
                <EmptyState icon="agent" title="No agents assigned" description="Create an edge agent and point it at this connector." />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">Agent</th><th scope="col">Status</th></tr></thead>
                    <tbody>
                      {c.agents.map((a) => (
                        <tr key={a.id}>
                          <td className="cell-primary"><Link href={`/t/${tenantId}/agents/${a.id}`}>{a.name}</Link></td>
                          <td><StatusBadge status={a.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <div style={{ height: 14 }} />
            <Panel title="Recent heartbeats" icon="history" description="The last 20 reports from this machine" flush>
              {c.heartbeats.length === 0 ? (
                <EmptyState icon="history" title="No heartbeats recorded" description="A connector reports in every few seconds once it is running." />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">When</th><th scope="col">Reported</th><th scope="col">Active runs</th><th scope="col">CPU</th><th scope="col">Memory</th><th scope="col">Latency</th></tr></thead>
                    <tbody>
                      {c.heartbeats.map((h) => (
                        <tr key={h.id}>
                          <td className="dim">{timeAgo(h.createdAt)}</td>
                          <td><Badge tone={h.status === "ok" ? "ok" : h.status === "draining" ? "warn" : "bad"}>{h.status}</Badge></td>
                          <td className="num">{h.activeRuns ?? "—"}</td>
                          <td className="num">{h.cpuPercent != null ? `${h.cpuPercent.toFixed(0)}%` : "—"}</td>
                          <td className="num">{h.memoryMb != null ? `${h.memoryMb} MB` : "—"}</td>
                          <td className="num">{duration(h.latencyMs)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <ConfirmDialog
              open={revokeOpen}
              onClose={() => { setRevokeOpen(false) }}
              busy={revoke.isPending}
              title={`Revoke ${c.name}?`}
              confirmLabel="Revoke permanently"
              phrase={c.name}
              description="This is permanent. Every request from this connector is rejected immediately, and its queued and running runs are failed. Enroll a new connector if that machine should come back."
              onConfirm={async () => {
                try {
                  await revoke.mutateAsync()
                  toast.show("Connector revoked.")
                  setRevokeOpen(false)
                } catch (err) {
                  toast.show(userMessage(err), "error")
                }
              }}
            />

            <EnrollmentModal issued={issued} onClose={() => setIssued(null)} />
          </>
        )}
      </Async>
    </div>
  )
}
