"use client"

import Link from "next/link"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useDecideApproval } from "@/features/approvals"
import { useCancelExecution, useExecution } from "@/features/executions"
import { Async, EmptyState } from "@/components/ui/states"
import { Badge, Button, CopyButton, Field, Modal, Panel, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { dateTime, duration, timeAgo } from "@/lib/format"

const LIVE = new Set(["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"])

export default function ExecutionPage({ params }: { params: Promise<{ tenantId: string; executionId: string }> }) {
  const { tenantId, executionId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const execution = useExecution(tenantId, executionId)
  const cancel = useCancelExecution(tenantId)
  const decide = useDecideApproval(tenantId)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [deciding, setDeciding] = useState<{ id: string; decision: "APPROVED" | "REJECTED" } | null>(null)
  const [note, setNote] = useState("")

  return (
    <div className="page-wrap">
      <Async query={execution} loadingLabel="Loading execution…">
        {(e) => {
          const live = LIVE.has(e.status)
          return (
            <>
              <PageHeader
                back={{ href: `/t/${tenantId}/workflows/${e.workflow.id}`, label: e.workflow.name }}
                eyebrow={<span className="mono">{e.id}</span>}
                title={`${e.workflow.name} · execution`}
                actions={
                  <>
                    <CopyButton value={e.id} label="Copy id" />
                    {live && can("WORKFLOW_EXECUTE" as never) ? (
                      <Button variant="danger" icon="x" onClick={() => setCancelOpen(true)}>Cancel execution</Button>
                    ) : null}
                  </>
                }
              />

              <div className="row-wrap" style={{ marginBottom: 14 }}>
                <StatusBadge status={e.status} />
                <Badge tone="muted">workflow v{e.workflowVersion}</Badge>
                <span className="dim">triggered by {e.triggeredBy?.displayName ?? e.triggeredBy?.email ?? "—"} {timeAgo(e.createdAt)}</span>
                {live ? <span className="status-live"><i />live</span> : null}
              </div>

              {e.error ? (
                <div className="notice bad" style={{ marginBottom: 14 }}>
                  <span className="icon"><Icon name="alert" size={17} /></span>
                  <div><strong>Failed</strong>{e.error}</div>
                </div>
              ) : null}

              <Panel title="Steps" icon="jobs" description="In order, with their approval gates">
                <div className="step-list">
                  {e.steps.map((s, i) => {
                    const approval = e.approvals.find((a) => a.requestedFor === s.stepKey)
                    const pending = approval?.status === "PENDING"
                    return (
                      <div key={s.id} className={s.stepType === "agent" ? "step-card" : "step-card approval"} style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
                        <div className="row-wrap">
                          <span className="step-n">{i + 1}</span>
                          <Badge tone={s.stepType === "agent" ? "muted" : "warn"}>{s.stepType === "agent" ? "agent step" : "approval gate"}</Badge>
                          <code className="mono">{s.stepKey}</code>
                          <StatusBadge status={s.status} />
                          {s.agentRunId ? (
                            <Link href={`/t/${tenantId}/runs/${s.agentRunId}`} className="text-button">view run<Icon name="arrowRight" size={13} /></Link>
                          ) : null}
                          <span className="dim" style={{ marginLeft: "auto" }}>
                            {s.finishedAt && s.startedAt ? duration(new Date(s.finishedAt).getTime() - new Date(s.startedAt).getTime()) : s.startedAt ? "running" : ""}
                          </span>
                        </div>

                        {s.error ? <p className="form-error">{s.error}</p> : null}

                        {approval ? (
                          <div style={{ paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                            <strong style={{ fontSize: "var(--t-base)" }}>{approval.reason}</strong>
                            {approval.requestedPayload?.description ? <p className="muted" style={{ margin: "4px 0" }}>{approval.requestedPayload.description}</p> : null}
                            <p className="dim" style={{ margin: "4px 0", fontSize: "var(--t-xs)" }}>
                              {approval.status === "PENDING"
                                ? `Waiting · expires ${dateTime(approval.expiresAt)}`
                                : `${approval.status.toLowerCase()} by ${approval.decidedBy?.displayName ?? approval.decidedBy?.email ?? "—"} ${timeAgo(approval.decidedAt)}`}
                            </p>
                            {approval.decisionNote ? <p style={{ margin: "4px 0", fontSize: "var(--t-sm)" }}>“{approval.decisionNote}”</p> : null}
                            {pending && can("WORKFLOW_APPROVE" as never) ? (
                              <div className="button-row" style={{ marginTop: 10 }}>
                                <Button variant="primary" icon="check" size="compact" onClick={() => { setDeciding({ id: approval.id, decision: "APPROVED" }); setNote("") }}>Approve</Button>
                                <Button variant="danger" icon="x" size="compact" onClick={() => { setDeciding({ id: approval.id, decision: "REJECTED" }); setNote("") }}>Reject</Button>
                              </div>
                            ) : pending ? (
                              <p className="dim" style={{ margin: "8px 0 0" }}>Your role cannot decide approvals.</p>
                            ) : null}
                          </div>
                        ) : null}

                        {typeof s.output === "object" && s.output !== null ? (
                          <details>
                            <summary className="dim" style={{ cursor: "pointer", fontSize: "var(--t-sm)" }}>Output</summary>
                            <pre className="code-block" style={{ maxHeight: 220, marginTop: 8 }}>
                              {typeof (s.output as { text?: string }).text === "string" ? (s.output as { text: string }).text : JSON.stringify(s.output, null, 2)}
                            </pre>
                          </details>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </Panel>

              <div style={{ height: 14 }} />
              <div className="split-grid">
                <Panel title="Input" icon="send">
                  <pre className="code-block" style={{ maxHeight: 240 }}>{e.input?.prompt || "—"}</pre>
                </Panel>
                <Panel title="Final output" icon="file" flush={!e.output?.text}>
                  {e.output?.text ? (
                    <pre className="code-block" style={{ maxHeight: 240 }}>{e.output.text}</pre>
                  ) : (
                    <EmptyState icon={live ? "clock" : "file"} title={live ? "Still running" : "No output"} description={live ? "The final output appears when the last step finishes." : undefined} />
                  )}
                </Panel>
              </div>

              <Modal
                open={cancelOpen}
                onClose={() => setCancelOpen(false)}
                title="Cancel this execution?"
                description="Pending approvals are cancelled and running agent runs are asked to stop."
                actions={
                  <>
                    <Button onClick={() => setCancelOpen(false)}>Keep running</Button>
                    <Button
                      variant="danger"
                      loading={cancel.isPending}
                      onClick={async () => {
                        try {
                          await cancel.mutateAsync(e.id)
                          toast.show("Execution cancelled.")
                          setCancelOpen(false)
                        } catch (err) {
                          toast.show(userMessage(err), "error")
                        }
                      }}
                    >
                      Cancel execution
                    </Button>
                  </>
                }
              >
                <div className="notice warn"><span className="icon"><Icon name="alert" size={16} /></span><div>Steps already finished keep their results.</div></div>
              </Modal>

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
                <Field label="Note" hint="Recorded with the decision and shown in the execution.">
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} autoFocus />
                </Field>
              </Modal>
            </>
          )
        }}
      </Async>
    </div>
  )
}
