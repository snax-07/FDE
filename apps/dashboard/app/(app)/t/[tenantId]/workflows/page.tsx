"use client"

import { use, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { usePermissions } from "@/hooks/use-permissions"
import { Button } from "@/components/ui/primitives"
import { PageHeader } from "@/components/app-shell"
import { useWorkflows } from "@/features/workflows"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Icon } from "@/components/ui/icons"
import { number } from "@/lib/format"
import { Badge, Pagination, StatusBadge } from "@/components/ui/primitives"
import { timeAgo } from "@/lib/format"

export default function WorkflowsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const router = useRouter()
  const { can } = usePermissions(tenantId)
  const [page, setPage] = useState(1)
  const workflows = useWorkflows(tenantId, { page, pageSize: 25 })

  return (
    <div className="page-wrap">
      <PageHeader
        title="Workflows"
        description="Chains of agent steps and approval gates. The engine runs each one as the user who triggered it, with that user's current permissions."
        actions={
          <>
            <Link href={`/t/${tenantId}/approvals`} className="button"><Icon name="approval" size={15} />Approvals</Link>
            {can("WORKFLOW_CREATE" as never) ? <Button variant="primary" icon="plus" onClick={() => router.push(`/t/${tenantId}/workflows/new`)}>New workflow</Button> : null}
          </>
        }
      />

      <Async query={workflows} skeleton={<section className="panel table-panel"><SkeletonTable rows={4} cols={5} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="workflow"
                title="No workflows yet"
                description="A workflow is a list of agent steps and approval gates. A step can use the output of any step before it, and an approval gate waits for a person."
                action={can("WORKFLOW_CREATE" as never) ? <Button variant="primary" icon="plus" onClick={() => router.push(`/t/${tenantId}/workflows/new`)}>New workflow</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Workflow</th><th scope="col">Status</th><th scope="col" className="num">Steps</th><th scope="col" className="num">Executions</th><th scope="col">Version</th><th scope="col">Updated</th></tr></thead>
                  <tbody>
                    {result.data.map((w) => (
                      <tr key={w.id}>
                        <td>
                          <div className="row" style={{ gap: 11 }}>
                            <span className="activity-icon"><Icon name="workflow" size={15} /></span>
                            <div style={{ minWidth: 0 }}>
                              <div className="cell-primary"><Link href={`/t/${tenantId}/workflows/${w.id}`}>{w.name}</Link></div>
                              <span className="cell-sub">{w.description || `${w.stepCount} step${w.stepCount === 1 ? "" : "s"}`}</span>
                            </div>
                          </div>
                        </td>
                        <td><StatusBadge status={w.status} /></td>
                        <td className="num">{w.stepCount}</td>
                        <td className="num">{number(w.executionCount)}</td>
                        <td><Badge tone="muted">v{w.version}</Badge></td>
                        <td className="dim">{timeAgo(w.updatedAt)}</td>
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
