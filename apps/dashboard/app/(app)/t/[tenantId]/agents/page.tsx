"use client"

import Link from "next/link"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useAgents } from "@/features/agents"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Chip, Pagination, SearchInput, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { number, timeAgo } from "@/lib/format"
import type { AgentStatus } from "@/features/agents"
const STATUSES: Array<AgentStatus | "ALL"> = ["ALL", "ACTIVE", "DRAFT", "PAUSED", "ARCHIVED"]

export default function AgentsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const { can } = usePermissions(tenantId)
  const [status, setStatus] = useState<AgentStatus | "ALL">("ALL")
  const [q, setQ] = useState("")
  const [page, setPage] = useState(1)

  const agents = useAgents(tenantId, { page, pageSize: 25, q: q || undefined, status: status === "ALL" ? undefined : status })
  const filtered = q.length > 0 || status !== "ALL"

  return (
    <div className="page-wrap">
      <PageHeader
        title="Agents"
        description="An agent is instructions plus a model and a policy. It only becomes runnable once a version is published."
        actions={
          can("AGENT_CREATE") ? (
            <Link href={`/t/${tenantId}/agents/new`} className="button primary">
              New agent
              <span className="btn-dot" aria-hidden><Icon name="plus" size={14} /></span>
            </Link>
          ) : null
        }
      />

      <div className="records-toolbar">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search by name or slug…" />
        <div className="toolbar-right">
          <span className="result-count">{agents.data ? `${number(agents.data.meta.total)} agent${agents.data.meta.total === 1 ? "" : "s"}` : ""}</span>
          <div className="chip-row">
            {STATUSES.map((s) => (
              <Chip key={s} on={status === s} onClick={() => { setStatus(s); setPage(1) }}>
                {s === "ALL" ? "All" : s.toLowerCase()}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <Async query={agents} skeleton={<section className="panel table-panel"><SkeletonTable rows={6} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon={filtered ? "search" : "agent"}
                title={filtered ? "No agents match" : "No agents yet"}
                description={
                  filtered
                    ? "Nothing in this workspace matches that search and filter."
                    : "Create one, write its instructions, publish version 1 — then it can run."
                }
                action={
                  filtered ? (
                    <button type="button" className="button" onClick={() => { setQ(""); setStatus("ALL") }}>Clear filters</button>
                  ) : can("AGENT_CREATE") ? (
                    <Link href={`/t/${tenantId}/agents/new`} className="button primary"><Icon name="plus" size={15} />New agent</Link>
                  ) : null
                }
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Agent</th>
                      <th scope="col">Status</th>
                      <th scope="col">Runs on</th>
                      <th scope="col">Published</th>
                      <th scope="col" className="num">Runs</th>
                      <th scope="col">Last run</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <div className="row" style={{ gap: 11 }}>
                            <span className="activity-icon"><Icon name="agent" size={15} /></span>
                            <div style={{ minWidth: 0 }}>
                              <div className="cell-primary">
                                <Link href={`/t/${tenantId}/agents/${a.id}`}>{a.name}</Link>
                              </div>
                              <span className="cell-sub">{a.description || a.slug}</span>
                            </div>
                          </div>
                        </td>
                        <td><StatusBadge status={a.status} /></td>
                        <td>
                          {a.executionTarget === "EDGE" ? (
                            <span className="row" style={{ gap: 6 }}>
                              <Badge tone="info">edge</Badge>
                              {a.connector
                                ? <Badge tone={a.connector.status === "ONLINE" ? "ok" : "bad"}>{a.connector.name}</Badge>
                                : <Badge tone="bad">no connector</Badge>}
                            </span>
                          ) : (
                            <Badge tone="muted">cloud</Badge>
                          )}
                        </td>
                        <td>{a.publishedVersion ? <span className="mono">v{a.publishedVersion}</span> : <span className="dim">not published</span>}</td>
                        <td className="num">{number(a.runCount)}</td>
                        <td className="dim">{timeAgo(a.lastRunAt)}</td>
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
