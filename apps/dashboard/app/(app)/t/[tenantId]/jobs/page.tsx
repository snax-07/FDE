"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useJobAction, useJobs } from "@/features/jobs"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Button, Chip, Pagination, StatusBadge } from "@/components/ui/primitives"
import { number } from "@/lib/format"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { duration, timeAgo } from "@/lib/format"

const STATUSES = ["ALL", "QUEUED", "RUNNING", "RETRYING", "SUCCEEDED", "FAILED", "DEAD", "CANCELLED"] as const

export default function JobsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("ALL")
  const [page, setPage] = useState(1)
  const jobs = useJobs(tenantId, { page, pageSize: 25, status: status === "ALL" ? undefined : status })
  const act = useJobAction(tenantId)
  const canManage = can("JOB_MANAGE" as never)

  return (
    <div className="page-wrap">
      <PageHeader
        title="Job queue"
        description="The durable queue behind cloud runs, workflow steps and expiries. Delivery is at-least-once, so every handler is idempotent."
      />

      <div className="records-toolbar">
        <div className="chip-row">
          {STATUSES.map((s) => (
            <Chip key={s} on={status === s} onClick={() => { setStatus(s); setPage(1) }}>
              {s === "ALL" ? "All jobs" : s.toLowerCase()}
            </Chip>
          ))}
        </div>
        <span className="result-count">{jobs.data ? `${number(jobs.data.meta.total)} job${jobs.data.meta.total === 1 ? "" : "s"}` : ""}</span>
      </div>

      <Async query={jobs} skeleton={<section className="panel table-panel"><SkeletonTable rows={6} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="jobs"
                title={status === "ALL" ? "Queue is empty" : `No ${status.toLowerCase()} jobs`}
                description={status === "ALL" ? "Nothing has been enqueued in this workspace. Runs, workflow steps and expiries all pass through here." : "Nothing is in that state right now."}
                action={status !== "ALL" ? <Button onClick={() => setStatus("ALL")}>Show all jobs</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Type</th><th scope="col">Status</th><th scope="col" className="num">Attempts</th><th scope="col">Last error</th><th scope="col">Created</th><th scope="col" /></tr></thead>
                  <tbody>
                    {result.data.map((j) => (
                      <tr key={j.id}>
                        <td><code className="mono">{j.type}</code></td>
                        <td>
                          <StatusBadge status={j.status} />
                          {j.nextRunAt && j.status === "RETRYING" ? <span className="cell-sub">retry {timeAgo(j.nextRunAt)}</span> : null}
                        </td>
                        <td className="num">{j.attempts} / {j.maxAttempts}</td>
                        <td className="dim" style={{ maxWidth: 280 }}>
                          {j.lastError ? (
                            <details>
                              <summary style={{ cursor: "pointer" }}>{j.lastError.slice(0, 60)}{j.lastError.length > 60 ? "…" : ""}</summary>
                              <pre className="code-block" style={{ marginTop: 8 }}>{j.lastError}</pre>
                              {j.attemptsLog.length > 0 ? (
                                <ul className="dim" style={{ fontSize: "var(--t-xs)", paddingLeft: 16, margin: "8px 0 0", lineHeight: 1.8 }}>
                                  {j.attemptsLog.map((a) => (
                                    <li key={a.attemptNo}>#{a.attemptNo} · {duration(a.durationMs)} · {a.error ?? "ok"}</li>
                                  ))}
                                </ul>
                              ) : null}
                            </details>
                          ) : "—"}
                        </td>
                        <td className="dim">{timeAgo(j.createdAt)}</td>
                        <td><div className="row-actions">
                          {canManage && (j.status === "DEAD" || j.status === "FAILED") ? (
                            <Button
                              size="compact"
                              icon="refresh"
                              onClick={async () => {
                                try {
                                  await act.mutateAsync({ id: j.id, action: "retry" })
                                  toast.show("Job re-queued.")
                                } catch (err) {
                                  toast.show(userMessage(err), "error")
                                }
                              }}
                            >
                              Retry
                            </Button>
                          ) : null}
                          {canManage && (j.status === "QUEUED" || j.status === "RETRYING") ? (
                            <Button
                              variant="danger"
                              size="compact"
                              icon="x"
                              onClick={async () => {
                                try {
                                  await act.mutateAsync({ id: j.id, action: "cancel" })
                                  toast.show("Job cancelled.")
                                } catch (err) {
                                  toast.show(userMessage(err), "error")
                                }
                              }}
                            >
                              Cancel
                            </Button>
                          ) : null}
                          </div>
                        </td>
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
    </div>
  )
}
