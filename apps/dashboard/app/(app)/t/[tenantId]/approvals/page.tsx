"use client"

import Link from "next/link"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useApprovals, useDecideApproval } from "@/features/approvals"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Button, Chip, Field, Modal, Panel, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { dateTime, timeAgo } from "@/lib/format"

const FILTERS = ["PENDING", "APPROVED", "REJECTED", "EXPIRED"] as const

export default function ApprovalsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const [status, setStatus] = useState<(typeof FILTERS)[number]>("PENDING")
  const approvals = useApprovals(tenantId, status)
  const decide = useDecideApproval(tenantId)
  const [deciding, setDeciding] = useState<{ id: string; decision: "APPROVED" | "REJECTED" } | null>(null)
  const [note, setNote] = useState("")

  const canApprove = can("WORKFLOW_APPROVE" as never)

  return (
    <div className="page-wrap">
      <PageHeader
        title="Approvals"
        description="Workflow steps waiting on a person. An approval that expires fails its execution, so these are worth clearing."
        actions={<Link href={`/t/${tenantId}/workflows`} className="button"><Icon name="workflow" size={15} />Workflows</Link>}
      />

      <div className="records-toolbar">
        <div className="chip-row">
          {FILTERS.map((f) => (
            <Chip key={f} on={status === f} onClick={() => setStatus(f)}>{f.toLowerCase()}</Chip>
          ))}
        </div>
        <span className="result-count">
          {approvals.data ? `${approvals.data.length} ${status.toLowerCase()}` : ""}
        </span>
      </div>

      <Async query={approvals} skeleton={<section className="panel"><SkeletonTable rows={3} cols={3} /></section>}>
        {(list) =>
          list.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon={status === "PENDING" ? "checkCircle" : "search"}
                title={status === "PENDING" ? "Nothing waiting on you" : `No ${status.toLowerCase()} approvals`}
                description={status === "PENDING" ? "When a workflow reaches an approval gate, it appears here until someone decides." : "Nothing in this workspace has that outcome yet."}
              />
            </section>
          ) : (
            <div className="stack">
              {list.map((a) => (
                <Panel key={a.id}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
                      <div style={{ minWidth: 260, flex: 1 }}>
                        <strong style={{ fontSize: "var(--t-md)" }}>{a.reason}</strong>
                        <p className="muted" style={{ margin: "4px 0 0" }}>
                          {a.workflowExecution ? (
                            <>
                              <Link href={`/t/${tenantId}/executions/${a.workflowExecution.id}`}>{a.workflowExecution.workflow.name}</Link>
                              {" · "}
                            </>
                          ) : null}
                          step <code className="mono">{a.requestedFor}</code> · raised {timeAgo(a.createdAt)}
                        </p>
                        {a.requestedPayload?.description ? <p style={{ margin: "8px 0 0", fontSize: "var(--t-base)" }}>{a.requestedPayload.description}</p> : null}
                        {a.status === "PENDING" && a.expiresAt ? <p className="dim" style={{ margin: "8px 0 0", fontSize: "var(--t-xs)" }}><Icon name="clock" size={11} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />Expires {dateTime(a.expiresAt)}</p> : null}
                        {a.decidedAt ? (
                          <p className="dim" style={{ margin: "6px 0 0", fontSize: "var(--t-xs)" }}>
                            {a.status.toLowerCase()} by {a.decidedBy?.displayName ?? a.decidedBy?.email ?? "—"} {timeAgo(a.decidedAt)}
                            {a.decisionNote ? ` — “${a.decisionNote}”` : ""}
                          </p>
                        ) : null}
                      </div>
                      <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
                        <StatusBadge status={a.status} />
                        {a.status === "PENDING" && canApprove ? (
                          <>
                            <Button variant="primary" icon="check" onClick={() => { setDeciding({ id: a.id, decision: "APPROVED" }); setNote("") }}>Approve</Button>
                            <Button variant="danger" icon="x" onClick={() => { setDeciding({ id: a.id, decision: "REJECTED" }); setNote("") }}>Reject</Button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {a.requestedPayload?.previousOutputs && Object.keys(a.requestedPayload.previousOutputs).length > 0 ? (
                      <details style={{ marginTop: 14 }}>
                        <summary className="dim" style={{ cursor: "pointer", fontSize: "var(--t-sm)", fontWeight: 600 }}>What the earlier steps produced</summary>
                        <div className="stack" style={{ gap: 10, marginTop: 10 }}>
                          {Object.entries(a.requestedPayload.previousOutputs).map(([key, value]) => (
                            <div key={key}>
                              <code className="mono">{key}</code>
                              <pre className="code-block" style={{ maxHeight: 180, marginTop: 5 }}>{value}</pre>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </div>
                </Panel>
              ))}
            </div>
          )
        }
      </Async>

      <Modal
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        title={deciding?.decision === "APPROVED" ? "Approve this step?" : "Reject this step?"}
        description={deciding?.decision === "APPROVED" ? "The workflow continues to the next step." : "The execution fails and stops here."}
        actions={
          <>
            <Button onClick={() => setDeciding(null)}>Cancel</Button>
            <Button
              variant={deciding?.decision === "APPROVED" ? "primary" : "danger"}
              icon={deciding?.decision === "APPROVED" ? "check" : "x"}
              loading={decide.isPending}
              onClick={async () => {
                try {
                  await decide.mutateAsync({ id: deciding!.id, decision: deciding!.decision, note: note.trim() || undefined })
                  toast.show(deciding!.decision === "APPROVED" ? "Approved." : "Rejected.")
                  setDeciding(null)
                } catch (err) {
                  toast.show(userMessage(err), "error")
                }
              }}
            >
              {deciding?.decision === "APPROVED" ? "Approve" : "Reject"}
            </Button>
          </>
        }
      >
        <Field label="Note" hint="Recorded with the decision.">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} autoFocus />
        </Field>
      </Modal>
    </div>
  )
}
