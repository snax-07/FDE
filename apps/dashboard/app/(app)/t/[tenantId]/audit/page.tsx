"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { useAuditLog, useVerifyAuditChain } from "@/features/audit"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, Chip, Pagination, SearchInput } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { number } from "@/lib/format"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { dateTime } from "@/lib/format"

const OUTCOMES = ["ALL", "SUCCESS", "FAILURE", "DENIED"] as const

export default function AuditPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const [page, setPage] = useState(1)
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>("ALL")
  const [action, setAction] = useState("")
  const [verified, setVerified] = useState<{ ok: boolean; checked: number; brokenAtSeq?: number } | null>(null)

  const logs = useAuditLog(tenantId, { page, pageSize: 50, order: "desc", outcome: outcome === "ALL" ? undefined : outcome, action: action || undefined })
  const verify = useVerifyAuditChain(tenantId)

  return (
    <div className="page-wrap">
      <PageHeader
        title="Audit log"
        description="Every security-relevant change, hash-chained so tampering is detectable."
        actions={
          <Button
            icon="shield"
            loading={verify.isPending}
            onClick={async () => {
              try {
                const r = await verify.mutateAsync()
                setVerified(r)
                toast.show(r.ok ? `Chain intact across ${r.checked} entries.` : `Chain broken at entry ${r.brokenAtSeq}.`, r.ok ? "ok" : "error")
              } catch (err) {
                toast.show(userMessage(err), "error")
              }
            }}
          >
            Verify chain
          </Button>
        }
      />

      {verified ? (
        <div className={verified.ok ? "notice good" : "notice bad"} style={{ marginBottom: 14 }}>
          <span className="icon"><Icon name={verified.ok ? "checkCircle" : "alert"} size={17} /></span>
          <div>
            <strong>{verified.ok ? "Chain intact" : `Chain broken at sequence ${verified.brokenAtSeq}`}</strong>
            {verified.checked.toLocaleString()} entries recomputed.
            {verified.ok ? " Every entry hashes to its successor." : " Entries from that point on cannot be trusted."}
          </div>
        </div>
      ) : null}

      <div className="records-toolbar">
        <SearchInput value={action} onChange={(v) => { setAction(v); setPage(1) }} placeholder="Filter by action prefix, e.g. agent." />
        <div className="toolbar-right">
          <span className="result-count">{logs.data ? `${number(logs.data.meta.total)} entries` : ""}</span>
          <div className="chip-row">
            {OUTCOMES.map((o) => (
              <Chip key={o} on={outcome === o} onClick={() => { setOutcome(o); setPage(1) }}>
                {o === "ALL" ? "All" : o.toLowerCase()}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <Async query={logs} skeleton={<section className="panel table-panel"><SkeletonTable rows={10} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="audit"
                title="No entries match"
                description="Every change in this workspace is recorded here. Try clearing the filters."
                action={action || outcome !== "ALL" ? <Button onClick={() => { setAction(""); setOutcome("ALL") }}>Clear filters</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col" className="num">#</th><th scope="col">When</th><th scope="col">Action</th><th scope="col">Outcome</th><th scope="col">Actor</th><th scope="col">Entity</th><th scope="col">Details</th></tr></thead>
                  <tbody>
                    {result.data.map((e) => (
                      <tr key={e.id}>
                        <td className="dim num mono">{e.seq}</td>
                        <td className="dim" style={{ whiteSpace: "nowrap" }}>{dateTime(e.createdAt)}</td>
                        <td><code className="mono">{e.action}</code></td>
                        <td><Badge tone={e.outcome === "SUCCESS" ? "ok" : e.outcome === "DENIED" ? "warn" : "bad"}>{e.outcome.toLowerCase()}</Badge></td>
                        <td className="dim">
                          <span className="row" style={{ gap: 6 }}>
                            {e.actor?.displayName ?? e.actor?.email ?? e.actorType}
                            {e.apiKeyId ? <Badge tone="muted">api key</Badge> : null}
                          </span>
                        </td>
                        <td className="dim">{e.entityType ? `${e.entityType}` : "—"}</td>
                        <td>
                          {e.metadata && Object.keys(e.metadata).length > 0 ? (
                            <details>
                              <summary style={{ cursor: "pointer" }} className="dim">view</summary>
                              <pre className="code-block" style={{ maxWidth: 380, marginTop: 8 }}>{JSON.stringify(e.metadata, null, 2)}</pre>
                              {e.ip ? <div className="dim" style={{ fontSize: "var(--t-xs)", marginTop: 4 }}>IP {e.ip}</div> : null}
                              {e.requestId ? <div className="dim" style={{ fontSize: "var(--t-xs)" }}>Request {e.requestId}</div> : null}
                            </details>
                          ) : <span className="dim">—</span>}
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
