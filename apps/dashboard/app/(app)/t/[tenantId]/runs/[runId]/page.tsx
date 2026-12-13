"use client"

import Link from "next/link"
import { use, useEffect, useRef, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useCancelRun, useRun, useRunLogs } from "@/features/runs"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, CopyButton, KeyValue, Modal, Panel, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { dateTime, duration, number } from "@/lib/format"
import { TERMINAL_RUN_STATUSES, type RunDetail } from "@/features/runs"
export default function RunPage({ params }: { params: Promise<{ tenantId: string; runId: string }> }) {
  const { tenantId, runId } = use(params)
  const { can } = usePermissions(tenantId)
  const toast = useToast()
  const run = useRun(tenantId, runId)
  const cancel = useCancelRun(tenantId)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const live = Boolean(run.data && !TERMINAL_RUN_STATUSES.has(run.data.status))
  const { logs, query: logQuery } = useRunLogs(tenantId, runId, live)
  const logEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (live) logEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [logs.length, live])

  return (
    <div className="page-wrap">
      <Async query={run} loadingLabel="Loading run…">
        {(data: RunDetail) => (
          <>
            <PageHeader
              back={{ href: `/t/${tenantId}/runs`, label: "All runs" }}
              eyebrow={<span className="mono">{data.id}</span>}
              title={data.agent.name ? `${data.agent.name} · run` : `Run ${data.id.slice(0, 8)}`}
              actions={
                <>
                  <CopyButton value={data.id} label="Copy run id" />
                  {data.agent.id ? (
                    <Link href={`/t/${tenantId}/agents/${data.agent.id}`} className="button"><Icon name="agent" size={15} />Open agent</Link>
                  ) : null}
                  {!TERMINAL_RUN_STATUSES.has(data.status) && can("RUN_CANCEL" as never) ? (
                    <Button variant="danger" icon="x" onClick={() => setConfirmCancel(true)} disabled={Boolean(data.cancelRequestedAt)}>
                      {data.cancelRequestedAt ? "Cancelling…" : "Cancel run"}
                    </Button>
                  ) : null}
                </>
              }
            />

            <div className="row-wrap" style={{ marginBottom: 14 }}>
              <StatusBadge status={data.status} />
              <Badge tone={data.executionTarget === "EDGE" ? "info" : "muted"}>{data.executionTarget.toLowerCase()}</Badge>
              {data.agentVersion ? <Badge tone="muted">v{data.agentVersion}</Badge> : null}
              {data.model ? <Badge tone="muted">{data.model}</Badge> : null}
              {data.attempt > 1 ? <Badge tone="warn">attempt {data.attempt}</Badge> : null}
              {live ? <span className="status-live"><i />live</span> : null}
            </div>

            {data.error ? (
              <div className="notice bad" style={{ marginBottom: 14 }}>
                <span className="icon"><Icon name="alert" size={17} /></span>
                <div>
                  <strong>{data.errorCode ?? "Failed"}</strong>
                  {data.error}
                </div>
              </div>
            ) : null}

            <div className="split-grid">
              <Panel
                title="Input"
                icon="send"
                action={data.input?.prompt ? <CopyButton value={data.input.prompt} label="Copy" compact /> : null}
              >
                <pre className="code-block" style={{ maxHeight: 300 }}>{data.input?.prompt ?? "—"}</pre>
                {data.input?.context ? (
                  <details style={{ marginTop: 10 }}>
                    <summary className="dim" style={{ cursor: "pointer", fontSize: "var(--t-sm)" }}>Context</summary>
                    <pre className="code-block" style={{ marginTop: 8, maxHeight: 220 }}>{JSON.stringify(data.input.context, null, 2)}</pre>
                  </details>
                ) : null}
              </Panel>

              <Panel
                title="Output"
                icon="file"
                flush={!data.output?.text}
                action={data.output?.text ? <CopyButton value={data.output.text} label="Copy" compact /> : null}
              >
                {data.output?.text ? (
                  <pre className="code-block" style={{ maxHeight: 300 }}>{data.output.text}</pre>
                ) : live ? (
                  <EmptyState icon="clock" title="Still running" description="The output appears here the moment the agent finishes." />
                ) : (
                  <EmptyState icon="file" title="No output" description={data.error ? "The run did not complete successfully." : "This run produced no text."} />
                )}
              </Panel>
            </div>

            <div style={{ height: 14 }} />
            <Panel title="Timing and usage" icon="clock">
              <div className="split-grid">
                <KeyValue
                  rows={[
                    { k: "Created", v: dateTime(data.createdAt) },
                    { k: "Started", v: dateTime(data.startedAt) },
                    { k: "Finished", v: dateTime(data.finishedAt) },
                  ]}
                />
                <KeyValue
                  rows={[
                    { k: "Total", v: duration(data.totalLatencyMs) },
                    { k: "Model latency", v: duration(data.llmLatencyMs) },
                    { k: "Tokens in / out", v: `${number(data.promptTokens)} / ${number(data.completionTokens)}` },
                  ]}
                />
              </div>
            </Panel>

            <div style={{ height: 14 }} />
            <Panel
              title="Logs"
              icon="logs"
              description={logs.length ? `${logs.length} entr${logs.length === 1 ? "y" : "ies"}${live ? " · tailing" : ""}` : undefined}
              action={live ? <span className="status-live"><i />tailing</span> : null}
            >
              {logQuery.isPending && logs.length === 0 ? (
                <SkeletonTable rows={4} cols={3} />
              ) : logs.length === 0 ? (
                <EmptyState icon="logs" title="No log entries" description="The executor writes here as the run progresses." />
              ) : (
                <div className="log-view">
                  {logs.map((l) => (
                    <div key={l.seq} className={`log-line ${l.level.toLowerCase()}`}>
                      <time>{new Date(l.createdAt).toLocaleTimeString()}</time>
                      <span style={{ minWidth: 44, fontWeight: 700 }}>{l.level}</span>
                      <span style={{ minWidth: 76, opacity: 0.7 }}>{l.source}</span>
                      <span style={{ flex: 1 }}>{l.message}</span>
                    </div>
                  ))}
                  <div ref={logEnd} />
                </div>
              )}
            </Panel>

            <div style={{ height: 14 }} />
            {data.spans.length > 0 ? (
              <Panel title="Trace" icon="history" flush>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">Span</th><th scope="col">Status</th><th scope="col">Duration</th><th scope="col">Started</th></tr></thead>
                    <tbody>
                      {data.spans.map((s) => (
                        <tr key={s.id}>
                          <td className="cell-primary">{s.name}</td>
                          <td><Badge tone={s.status === "OK" ? "ok" : "bad"}>{s.status}</Badge></td>
                          <td>{duration(s.durationMs)}</td>
                          <td className="dim">{dateTime(s.startedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ) : null}

            <Modal
              open={confirmCancel}
              onClose={() => setConfirmCancel(false)}
              title="Cancel this run?"
              description={
                data.status === "QUEUED"
                  ? "It has not started, so it stops immediately."
                  : "Cancellation is cooperative: the executor stops at its next check, which can take a few seconds."
              }
              actions={
                <>
                  <Button onClick={() => setConfirmCancel(false)}>Keep running</Button>
                  <Button
                    variant="danger"
                    loading={cancel.isPending}
                    onClick={async () => {
                      try {
                        await cancel.mutateAsync(data.id)
                        toast.show("Cancellation requested.")
                        setConfirmCancel(false)
                      } catch (err) {
                        toast.show(userMessage(err), "error")
                      }
                    }}
                  >
                    Cancel run
                  </Button>
                </>
              }
            >
              <div className="notice warn"><span className="icon"><Icon name="alert" size={16} /></span><div>Any work already billed by the provider is not refunded.</div></div>
            </Modal>
          </>
        )}
      </Async>
    </div>
  )
}
