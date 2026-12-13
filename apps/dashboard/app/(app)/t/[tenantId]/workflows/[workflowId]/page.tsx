"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { WorkflowBuilder, validateDefinition } from "@/components/workflow-builder"
import { usePermissions } from "@/hooks/use-permissions"
import { useAgents } from "@/features/agents"
import { useExecutions } from "@/features/executions"
import { type WorkflowDefinition, useExecuteWorkflow, useSaveWorkflow, useWorkflow, useWorkflowStatus } from "@/features/workflows"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, Field, Modal, Panel, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { timeAgo } from "@/lib/format"

export default function WorkflowPage({ params }: { params: Promise<{ tenantId: string; workflowId: string }> }) {
  const { tenantId, workflowId } = use(params)
  const router = useRouter()
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const workflow = useWorkflow(tenantId, workflowId)
  const agents = useAgents(tenantId, { pageSize: 100, status: "ACTIVE" })
  const save = useSaveWorkflow(tenantId, workflowId)
  const setStatus = useWorkflowStatus(tenantId, workflowId)
  const execute = useExecuteWorkflow(tenantId, workflowId)
  const executions = useExecutions(tenantId, { workflowId, pageSize: 10 })

  const [draft, setDraft] = useState<{ name: string; description: string; definition: WorkflowDefinition } | null>(null)
  const [runOpen, setRunOpen] = useState(false)
  const [prompt, setPrompt] = useState("")
  const [archiveOpen, setArchiveOpen] = useState(false)

  // The saved workflow is the baseline; `draft` holds edits only, so there is
  // nothing to copy in when the query resolves.
  const base = workflow.data
    ? { name: workflow.data.name, description: workflow.data.description ?? "", definition: workflow.data.definition }
    : null
  const current = draft ?? base

  const runnable = (agents.data?.data ?? []).filter((a) => a.publishedVersion !== null)
  const issues = current ? validateDefinition(current.definition, runnable) : []
  const dirty = Boolean(
    base && draft &&
    (draft.name !== base.name ||
      draft.description !== base.description ||
      JSON.stringify(draft.definition) !== JSON.stringify(base.definition)),
  )

  return (
    <div className="page-wrap">
      <Async query={workflow} loadingLabel="Loading workflow…">
        {(w) => {
          const archived = w.status === "ARCHIVED"
          const canEdit = can("WORKFLOW_UPDATE" as never) && !archived
          return (
            <>
              <PageHeader
                back={{ href: `/t/${tenantId}/workflows`, label: "All workflows" }}
                eyebrow={`${w.definition.steps.length} step${w.definition.steps.length === 1 ? "" : "s"} · v${w.version}`}
                title={w.name}
                description={w.description ?? undefined}
                actions={
                  <>
                    {w.status === "ACTIVE" && can("WORKFLOW_EXECUTE" as never) ? <Button variant="primary" icon="run" onClick={() => setRunOpen(true)}>Run</Button> : null}
                    {!archived && can("WORKFLOW_UPDATE" as never) ? (
                      <Button
                        icon={w.status === "ACTIVE" ? "pause" : "check"}
                        loading={setStatus.isPending}
                        onClick={async () => {
                          try {
                            await setStatus.mutateAsync(w.status === "ACTIVE" ? "disable" : "activate")
                            toast.show(w.status === "ACTIVE" ? "Workflow disabled." : "Workflow activated.")
                          } catch (err) {
                            toast.show(userMessage(err), "error")
                          }
                        }}
                      >
                        {w.status === "ACTIVE" ? "Disable" : "Activate"}
                      </Button>
                    ) : null}
                    {!archived && can("WORKFLOW_DELETE" as never) ? <Button variant="danger" icon="archive" onClick={() => setArchiveOpen(true)}>Archive</Button> : null}
                  </>
                }
              />

              <div className="row-wrap" style={{ marginBottom: 14 }}>
                <StatusBadge status={w.status} />
                <Badge tone="muted">v{w.version}</Badge>
                <span className="dim">{w.executionCount} execution{w.executionCount === 1 ? "" : "s"}</span>
              </div>

              {w.status === "DISABLED" ? (
                <div className="notice warn" style={{ marginBottom: 14 }}>
                  <span className="icon"><Icon name="pause" size={17} /></span>
                  <div><strong>Disabled</strong>Only active workflows can be executed. Activate it when you are ready.</div>
                </div>
              ) : null}

              <Panel
                title="Steps"
                icon="jobs"
                description="Run in order — a step can use the output of any step before it"
                action={
                  canEdit && dirty ? (
                    <div className="row" style={{ gap: 8 }}>
                      <Button size="compact" onClick={() => setDraft(null)}>Discard</Button>
                      <Button
                        variant="primary"
                        size="compact"
                        icon="check"
                        loading={save.isPending}
                        disabled={issues.length > 0 || !current!.name.trim()}
                        onClick={async () => {
                          try {
                            await save.mutateAsync({ name: current!.name.trim(), description: current!.description.trim() || undefined, definition: current!.definition })
                            toast.show("Workflow saved. Running executions keep the version they started on.")
                            setDraft(null)
                          } catch (err) {
                            toast.show(userMessage(err), "error")
                          }
                        }}
                      >
                        Save changes
                      </Button>
                    </div>
                  ) : null
                }
              >
                <div className="stack" style={{ gap: 14 }}>
                  {canEdit && current ? (
                    <>
                      <Field label="Name" required>
                        <input value={current.name} onChange={(e) => setDraft({ ...current, name: e.target.value })} maxLength={80} />
                      </Field>
                      <Field label="Description">
                        <input value={current.description} onChange={(e) => setDraft({ ...current, description: e.target.value })} maxLength={500} />
                      </Field>
                      <WorkflowBuilder definition={current.definition} onChange={(definition) => setDraft({ ...current, definition })} agents={runnable} />
                      {issues.length > 0 ? (
                        <div className="notice warn">
                          <span className="icon"><Icon name="alert" size={16} /></span>
                          <div>{issues.length} issue{issues.length === 1 ? "" : "s"} to fix before saving.</div>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className="step-list">
                      {w.definition.steps.map((s, i) => (
                        <div key={s.key}>
                          {i > 0 ? <div className="step-connector" aria-hidden /> : null}
                          <div className={s.type === "agent" ? "step-card" : "step-card approval"}>
                            <span className="step-n">{i + 1}</span>
                            <div className="step-body">
                              <strong>
                                {s.type === "agent" ? (
                                  <Link href={`/t/${tenantId}/agents/${s.agentId}`} style={{ textDecoration: "none" }}>
                                    {runnable.find((a) => a.id === s.agentId)?.name ?? s.agentId.slice(0, 8)}
                                  </Link>
                                ) : s.title}
                              </strong>
                              <span className="dim mono" style={{ fontSize: "var(--t-xs)" }}>{s.key}</span>
                            </div>
                            <Badge tone={s.type === "agent" ? "muted" : "warn"}>{s.type === "agent" ? "agent step" : "approval gate"}</Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Panel>

              <div style={{ height: 14 }} />
              <Panel title="Recent executions" icon="history" flush>
                {executions.isPending ? (
                  <SkeletonTable rows={3} cols={3} />
                ) : (executions.data?.data.length ?? 0) === 0 ? (
                  <EmptyState icon="history" title="Never executed" description={w.status === "ACTIVE" ? "Run it and the executions appear here." : "Activate the workflow first."} />
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead><tr><th scope="col">Status</th><th scope="col">Triggered by</th><th scope="col">Version</th><th scope="col">Started</th></tr></thead>
                      <tbody>
                        {executions.data!.data.map((e) => (
                          <tr key={e.id}>
                            <td><Link href={`/t/${tenantId}/executions/${e.id}`} style={{ textDecoration: "none" }}><StatusBadge status={e.status} /></Link></td>
                            <td className="dim">{e.triggeredBy?.displayName ?? e.triggeredBy?.email ?? "—"}</td>
                            <td><Badge tone="muted">v{e.workflowVersion}</Badge></td>
                            <td className="dim">{timeAgo(e.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>

              <Modal
                open={runOpen}
                onClose={() => setRunOpen(false)}
                title={`Run ${w.name}`}
                description="The first step receives this as {{input.prompt}}."
                actions={
                  <>
                    <Button onClick={() => setRunOpen(false)}>Cancel</Button>
                    <Button
                      variant="primary"
                      icon="run"
                      loading={execute.isPending}
                      onClick={async () => {
                        try {
                          const ex = await execute.mutateAsync({ input: { prompt } })
                          toast.show("Execution started.")
                          setRunOpen(false)
                          setPrompt("")
                          router.push(`/t/${tenantId}/executions/${ex.id}`)
                        } catch (err) {
                          toast.show(userMessage(err), "error")
                        }
                      }}
                    >
                      Start execution
                    </Button>
                  </>
                }
              >
                <Field label="Input">
                  <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6} maxLength={100_000} autoFocus />
                </Field>
              </Modal>

              <ConfirmDialog
                open={archiveOpen}
                onClose={() => setArchiveOpen(false)}
                busy={setStatus.isPending}
                title={`Archive ${w.name}?`}
                confirmLabel="Archive permanently"
                description="Archiving is permanent. The workflow cannot be edited, executed or restored. Executions already finished are kept."
                onConfirm={async () => {
                  try {
                    await setStatus.mutateAsync("archive")
                    toast.show("Workflow archived.")
                    setArchiveOpen(false)
                  } catch (err) {
                    toast.show(userMessage(err), "error")
                  }
                }}
              />
            </>
          )
        }}
      </Async>
    </div>
  )
}
