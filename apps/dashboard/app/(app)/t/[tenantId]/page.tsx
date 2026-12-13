"use client"

import Link from "next/link"
import { use } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useSystemHealth, useTenantOverview } from "@/features/tenant"
import { Async, ErrorState, EmptyState, SkeletonCards, SkeletonTable } from "@/components/ui/states"
import { Badge, Bars, Meter, Panel, StatusBadge, statusTone } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { duration, number, sum, timeAgo } from "@/lib/format"
import type { TenantOverview } from "@/features/tenant"
const RUN_ORDER = ["SUCCEEDED", "RUNNING", "QUEUED", "WAITING_FOR_APPROVAL", "FAILED", "TIMED_OUT", "CANCELLED"] as const
const SHORT: Record<string, string> = {
  SUCCEEDED: "OK", RUNNING: "Run", QUEUED: "Queue", WAITING_FOR_APPROVAL: "Wait",
  FAILED: "Fail", TIMED_OUT: "Time", CANCELLED: "Canc",
}

export default function OverviewPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const { can, tenant } = usePermissions(tenantId)
  const overview = useTenantOverview(tenantId)
  const health = useSystemHealth(tenantId)

  const at = (p: string) => `/t/${tenantId}${p}`

  return (
    <div className="page-wrap">
      <PageHeader
        eyebrow={<><Icon name="sparkle" size={12} /> Workspace</>}
        title={tenant?.name ?? "Overview"}
        description={tenant?.description ?? "What is running in this workspace right now."}
        actions={
          <>
            <Link href={at("/chat")} className="button"><Icon name="chat" size={15} />Open chat</Link>
            {can("AGENT_CREATE") ? (
              <Link href={at("/agents/new")} className="button primary">
                New agent
                <span className="btn-dot" aria-hidden><Icon name="plus" size={14} /></span>
              </Link>
            ) : null}
          </>
        }
      />

      {health.data && health.data.workers.alive === 0 ? (
        <div className="notice bad" style={{ marginBottom: 16 }}>
          <span className="icon"><Icon name="alert" size={17} /></span>
          <div>
            <strong>No worker is running</strong>
            Cloud runs stay queued, chat never replies, and connectors are never marked offline.
            Start one with <code>npm run worker</code> in <code>apps/cloud</code>.
          </div>
        </div>
      ) : null}

      <Async query={overview} skeleton={<SkeletonCards />} loadingLabel="Loading workspace activity…">
        {(data) => <OverviewBody data={data} tenantId={tenantId} can={can} />}
      </Async>

      <div className="lower-grid" style={{ marginTop: 14 }}>
        <Panel
          title="Recent runs"
          description="The last executions in this workspace"
          icon="runs"
          flush
          action={can("RUN_READ") ? <Link href={at("/runs")} className="text-button">View all<Icon name="arrowRight" size={13} /></Link> : null}
        >
          {!can("RUN_READ") ? (
            <EmptyState icon="shield" title="Runs are not visible to your role" description="Ask an owner for the Run read permission." />
          ) : (
            <Async query={overview} skeleton={<SkeletonTable rows={5} cols={3} />}>
              {(data) =>
                data.recentRuns.length === 0 ? (
                  <EmptyState
                    icon="run"
                    title="No runs yet"
                    description="Publish an agent, then start a run or open a chat thread — every turn is a run."
                    action={can("AGENT_READ") ? <Link href={at("/agents")} className="button">Go to agents</Link> : null}
                  />
                ) : (
                  <ul className="activity-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {data.recentRuns.map((r) => (
                      <li className="activity-row" key={r.id}>
                        <Link href={at(`/runs/${r.id}`)}>
                          <span className={`activity-icon ${statusTone(r.status) === "bad" ? "rose" : statusTone(r.status) === "ok" ? "" : "amber"}`}>
                            <Icon name={statusTone(r.status) === "bad" ? "alert" : statusTone(r.status) === "ok" ? "check" : "clock"} size={15} />
                          </span>
                          <span className="activity-copy">
                            <strong>{r.agent.name}</strong>
                            <span>{duration(r.totalLatencyMs)} · {timeAgo(r.createdAt)}</span>
                          </span>
                          <StatusBadge status={r.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )
              }
            </Async>
          )}
        </Panel>

        <Panel title="System" description="Live from this workspace" icon="server" flush>
          {health.isPending ? (
            <SkeletonTable rows={5} cols={2} />
          ) : health.isError ? (
            <ErrorState error={health.error} onRetry={() => void health.refetch()} />
          ) : health.data ? (
            <ul className="status-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              <li className="status-row">
                <span>
                  <i className={`status-indicator ${statusTone(health.data.status) === "ok" ? "good" : statusTone(health.data.status) === "warn" ? "warn" : "bad"}`} />
                  Overall
                </span>
                <Badge tone={statusTone(health.data.status)}>{health.data.status}</Badge>
              </li>
              {Object.entries(health.data.dependencies).map(([name, dep]) => (
                <li className="status-row" key={name}>
                  <span style={{ textTransform: "capitalize" }}>{name}</span>
                  <Badge tone={dep.configured === false ? "muted" : dep.ok ? "ok" : "bad"}>
                    {dep.configured === false ? "not configured" : dep.ok ? `${dep.latencyMs ?? 0} ms` : "unreachable"}
                  </Badge>
                </li>
              ))}
              <li className="status-row">
                <span>Workers</span>
                <Badge tone={health.data.workers.alive > 0 ? "ok" : "bad"}>{health.data.workers.alive} alive</Badge>
              </li>
              <li className="status-row">
                <span>Queue</span>
                <Badge tone={(health.data.queue.counts.DEAD ?? 0) > 0 ? "bad" : "muted"}>
                  {number(sum(health.data.queue.counts))} jobs
                </Badge>
              </li>
              {health.data.queue.oldestQueuedAgeSeconds != null ? (
                <li className="status-row">
                  <span>Oldest queued</span>
                  <span className="dim">{duration(health.data.queue.oldestQueuedAgeSeconds * 1000)}</span>
                </li>
              ) : null}
            </ul>
          ) : null}
        </Panel>
      </div>
    </div>
  )
}

function OverviewBody({
  data, tenantId, can,
}: { data: TenantOverview; tenantId: string; can: (...p: never[]) => boolean }) {
  const at = (p: string) => `/t/${tenantId}${p}`

  const runs24 = sum(data.runsLast24h)
  const succeeded = data.runsLast24h.SUCCEEDED ?? 0
  const failed = (data.runsLast24h.FAILED ?? 0) + (data.runsLast24h.TIMED_OUT ?? 0)
  const inFlight = (data.runsLast24h.QUEUED ?? 0) + (data.runsLast24h.RUNNING ?? 0)
  const agentsTotal = sum(data.agents)
  const connectorsTotal = sum(data.connectors)
  const online = data.connectors.ONLINE ?? 0
  const successRate = runs24 > 0 ? Math.round((succeeded / runs24) * 100) : null

  // Each column is coloured by what its status means, so a wall of failures is
  // visible before anyone reads the labels.
  const bars = RUN_ORDER.filter((s) => (data.runsLast24h[s] ?? 0) > 0).map((s) => ({
    label: SHORT[s] ?? s,
    primary: data.runsLast24h[s] ?? 0,
    tone: statusTone(s),
    title: `${s.toLowerCase().replace(/_/g, " ")}: ${data.runsLast24h[s]}`,
  }))

  return (
    <>
      <div className="metric-grid">
        <a className="metric-card" href={at("/agents")}>
          <div className="metric-top">
            <span>Active agents</span>
            <span className="metric-icon dark"><Icon name="agent" size={15} /></span>
          </div>
          <div className="metric-value">{number(data.agents.ACTIVE ?? 0)}</div>
          <div className="metric-bottom"><span>{number(agentsTotal)} in this workspace</span></div>
          <div style={{ marginTop: 10 }}>
            <Meter value={data.agents.ACTIVE ?? 0} max={Math.max(1, agentsTotal)} />
          </div>
        </a>

        <a className="metric-card" href={at("/runs")}>
          <div className="metric-top">
            <span>Runs · 24h</span>
            <span className="metric-icon dark"><Icon name="runs" size={15} /></span>
          </div>
          <div className="metric-value">{number(runs24)}</div>
          <div className="metric-bottom">
            <span>{inFlight > 0 ? `${inFlight} in flight` : "Nothing in flight"}</span>
            {successRate == null ? null : successRate >= 95 ? (
              <span className="metric-delta"><Icon name="check" size={12} />{successRate}% succeeded</span>
            ) : (
              <Badge tone={successRate >= 80 ? "warn" : "bad"}>{successRate}% succeeded</Badge>
            )}
          </div>
        </a>

        <a className="metric-card" href={at("/runs?status=FAILED")}>
          <div className="metric-top">
            <span>Failed · 24h</span>
            <span className={`metric-icon ${failed > 0 ? "bad" : "good"}`}><Icon name={failed > 0 ? "alert" : "checkCircle"} size={15} /></span>
          </div>
          <div className="metric-value">{number(failed)}</div>
          <div className="metric-bottom">
            <span>{failed > 0 ? "Open the run to read the error" : "No failures in the last day"}</span>
          </div>
        </a>

        <a className="metric-card" href={at("/connectors")}>
          <div className="metric-top">
            <span>Connectors online</span>
            <span className={`metric-icon ${connectorsTotal === 0 ? "muted" : online > 0 ? "dark" : "warn"}`}><Icon name="connector" size={15} /></span>
          </div>
          <div className="metric-value">{number(online)}</div>
          <div className="metric-bottom">
            <span>{connectorsTotal === 0 ? "None enrolled — runs go to the cloud" : `${number(connectorsTotal)} registered`}</span>
          </div>
          {connectorsTotal > 0 ? (
            <div style={{ marginTop: 10 }}><Meter value={online} max={connectorsTotal} tone={online === connectorsTotal ? "good" : undefined} /></div>
          ) : null}
        </a>
      </div>

      {data.pendingApprovals > 0 || data.pendingInvitations > 0 ? (
        <div className="notice accent" style={{ marginTop: 14 }}>
          <span className="icon"><Icon name="bell" size={17} /></span>
          <div className="row-wrap" style={{ flex: 1, justifyContent: "space-between" }}>
            <div>
              <strong>Waiting on someone</strong>
              {[
                data.pendingApprovals > 0 ? `${data.pendingApprovals} approval${data.pendingApprovals === 1 ? "" : "s"}` : null,
                data.pendingInvitations > 0 ? `${data.pendingInvitations} invitation${data.pendingInvitations === 1 ? "" : "s"}` : null,
              ].filter(Boolean).join(" · ")}
            </div>
            <div className="button-row">
              {data.pendingApprovals > 0 ? <Link href={at("/approvals")} className="button compact">Review approvals</Link> : null}
              {data.pendingInvitations > 0 && can("TENANT_MEMBER_READ" as never) ? (
                <Link href={at("/members")} className="button compact">Manage invitations</Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className="overview-grid" style={{ marginTop: 14 }}>
        <Panel
          title="Run outcomes"
          description="Every run started in the last 24 hours, by final state"
          icon="bolt"
          action={<Link href={at("/runs")} className="text-button">All runs<Icon name="arrowRight" size={13} /></Link>}
        >
          {bars.length === 0 ? (
            <EmptyState icon="run" title="No runs in the last 24 hours" description="Start one from an agent, or send a message in chat." />
          ) : (
            <>
              <Bars data={bars} />
              <p className="chart-note">
                {number(runs24)} run{runs24 === 1 ? "" : "s"} · {number(succeeded)} succeeded · {number(failed)} failed
              </p>
            </>
          )}
        </Panel>

        <Panel title="Next steps" description="The usual path through the product" icon="sparkle" flush>
          <Link href={at("/providers")} className="quick-action">
            <span className="quick-icon"><Icon name="provider" size={15} /></span>
            <span className="quick-copy"><strong>Connect a model</strong><small>Add a provider and test it</small></span>
            <span className="quick-arrow icon"><Icon name="chevronRight" size={15} /></span>
          </Link>
          <Link href={at("/agents")} className="quick-action">
            <span className="quick-icon"><Icon name="agent" size={15} /></span>
            <span className="quick-copy"><strong>Publish an agent</strong><small>An agent only runs once a version is published</small></span>
            <span className="quick-arrow icon"><Icon name="chevronRight" size={15} /></span>
          </Link>
          <Link href={at("/chat")} className="quick-action">
            <span className="quick-icon"><Icon name="chat" size={15} /></span>
            <span className="quick-copy"><strong>Talk to it</strong><small>Each turn in a thread is a run you can inspect</small></span>
            <span className="quick-arrow icon"><Icon name="chevronRight" size={15} /></span>
          </Link>
          <Link href={at("/members")} className="quick-action">
            <span className="quick-icon"><Icon name="members" size={15} /></span>
            <span className="quick-copy"><strong>Invite your team</strong><small>{number(data.members)} member{data.members === 1 ? "" : "s"} today</small></span>
            <span className="quick-arrow icon"><Icon name="chevronRight" size={15} /></span>
          </Link>
        </Panel>
      </div>
    </>
  )
}
