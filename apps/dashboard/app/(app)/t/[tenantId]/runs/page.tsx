"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { useRuns } from "@/features/runs"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Chip, Pagination, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { duration, number, timeAgo } from "@/lib/format"
import type { RunStatus } from "@/features/runs"
const STATUSES: Array<RunStatus | "ALL"> = ["ALL", "RUNNING", "QUEUED", "SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"]

function isRunStatus(v: string | null): v is RunStatus {
  return Boolean(v) && STATUSES.includes(v as RunStatus)
}

function RunsTable({ tenantId }: { tenantId: string }) {
  const search = useSearchParams()
  // Deep links from the overview ("3 failed in 24h") land on a filtered list.
  const initial = search.get("status")
  const [status, setStatus] = useState<RunStatus | "ALL">(isRunStatus(initial) ? initial : "ALL")
  const [page, setPage] = useState(1)
  const runs = useRuns(tenantId, { page, pageSize: 25, status: status === "ALL" ? undefined : status })

  return (
    <>
      <div className="records-toolbar">
        <div className="chip-row">
          {STATUSES.map((s) => (
            <Chip key={s} on={status === s} onClick={() => { setStatus(s); setPage(1) }}>
              {s === "ALL" ? "All runs" : s.toLowerCase().replace(/_/g, " ")}
            </Chip>
          ))}
        </div>
        <span className="result-count">
          {runs.data ? `${number(runs.data.meta.total)} run${runs.data.meta.total === 1 ? "" : "s"}` : ""}
        </span>
      </div>

      <Async query={runs} skeleton={<section className="panel table-panel"><SkeletonTable rows={8} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon={status === "ALL" ? "run" : "search"}
                title={status === "ALL" ? "No runs yet" : `No ${status.toLowerCase().replace(/_/g, " ")} runs`}
                description={
                  status === "ALL"
                    ? "Publish an agent and start a run, or send a message in chat — every turn is a run."
                    : "Nothing in this workspace is in that state right now."
                }
                action={status !== "ALL" ? <button type="button" className="button" onClick={() => setStatus("ALL")}>Show all runs</button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Status</th>
                      <th scope="col">Agent</th>
                      <th scope="col">Model</th>
                      <th scope="col" className="num">Duration</th>
                      <th scope="col">Started by</th>
                      <th scope="col">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <span className="row" style={{ gap: 6 }}>
                            <StatusBadge status={r.status} />
                            {r.cancelRequestedAt && r.status === "RUNNING" ? <Badge tone="warn">stopping</Badge> : null}
                          </span>
                        </td>
                        <td>
                          <div className="cell-primary">
                            <Link href={`/t/${tenantId}/runs/${r.id}`}>{r.agent.name ?? r.agent.id.slice(0, 8)}</Link>
                            {r.agentVersion ? <span className="dim mono"> v{r.agentVersion}</span> : null}
                          </div>
                          <span className="cell-sub">
                            {r.executionTarget === "EDGE" ? `edge · ${r.connector?.name ?? "connector"}` : "cloud"}
                            {r.attempt > 1 ? ` · attempt ${r.attempt}` : ""}
                          </span>
                        </td>
                        <td className="dim mono">{r.model ?? "—"}</td>
                        <td className="num">{duration(r.totalLatencyMs)}</td>
                        <td className="dim">{r.initiatedBy.displayName ?? r.initiatedBy.email ?? "—"}</td>
                        <td className="dim">{timeAgo(r.createdAt)}</td>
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
    </>
  )
}

export default function RunsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  return (
    <div className="page-wrap">
      <PageHeader
        title="Runs"
        description="Every execution of every agent, cloud or edge. The list refreshes on its own while anything is in flight."
        actions={<Link href={`/t/${tenantId}/jobs`} className="button"><Icon name="jobs" size={15} />Job queue</Link>}
      />
      <Suspense fallback={<section className="panel table-panel"><SkeletonTable rows={8} cols={5} /></section>}>
        <RunsTable tenantId={tenantId} />
      </Suspense>
    </div>
  )
}
