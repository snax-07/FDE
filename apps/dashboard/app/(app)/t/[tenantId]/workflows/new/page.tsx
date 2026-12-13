"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { WorkflowBuilder, validateDefinition } from "@/components/workflow-builder"
import { usePermissions } from "@/hooks/use-permissions"
import { useAgents } from "@/features/agents"
import { type WorkflowDefinition, useSaveWorkflow } from "@/features/workflows"
import { Button, Field, Panel } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { ErrorState, Loading } from "@/components/ui/states"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"

export default function NewWorkflowPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const router = useRouter()
  const toast = useToast()
  const { can, ready } = usePermissions(tenantId)
  const agents = useAgents(tenantId, { pageSize: 100, status: "ACTIVE" })
  const save = useSaveWorkflow(tenantId)

  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [definition, setDefinition] = useState<WorkflowDefinition>({ steps: [] })
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const runnable = (agents.data?.data ?? []).filter((a) => a.publishedVersion !== null)
  const issues = validateDefinition(definition, runnable)

  if (ready && !can("WORKFLOW_CREATE" as never)) {
    return <div className="page-wrap"><section className="panel"><ErrorState error={new ApiError("Your role cannot create workflows.", 403, "FORBIDDEN")} title="Not permitted" /></section></div>
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    try {
      const created = await save.mutateAsync({ name: name.trim(), description: description.trim() || undefined, definition })
      toast.show("Workflow created. Activate it to allow executions.")
      router.push(`/t/${tenantId}/workflows/${created.id}`)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      setError(userMessage(err))
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        back={{ href: `/t/${tenantId}/workflows`, label: "All workflows" }}
        eyebrow="Create"
        title="New workflow"
        description="Steps run in order. An agent step runs an agent; an approval gate waits for a person."
      />

      <form onSubmit={submit} noValidate className="stack" style={{ maxWidth: 880 }}>
        <Panel title="Basics" icon="workflow">
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Name" required error={fieldErrors.name}>
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus placeholder="Invoice approval chain" />
            </Field>
            <Field label="Description" error={fieldErrors.description}>
              <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="What this chain does" />
            </Field>
          </div>
        </Panel>

        <Panel title="Steps" icon="jobs" description="Run in order, top to bottom">
          {agents.isPending ? <Loading label="Loading agents…" /> : runnable.length === 0 ? (
            <div className="notice warn">
              <span className="icon"><Icon name="alert" size={16} /></span>
              <div>
                <strong>No runnable agent in this workspace</strong>
                An agent step needs an agent that is active and has a published version.{" "}
                <Link href={`/t/${tenantId}/agents`} className="text-button">Go to agents<Icon name="arrowRight" size={13} /></Link>
              </div>
            </div>
          ) : (
            <WorkflowBuilder definition={definition} onChange={setDefinition} agents={runnable} />
          )}
        </Panel>

        {error ? <p className="form-error" role="alert">{error}</p> : null}

        <div className="row-wrap">
          <Button type="submit" variant="primary" icon="check" loading={save.isPending} disabled={issues.length > 0 || !name.trim()}>Create workflow</Button>
          <Button onClick={() => router.push(`/t/${tenantId}/workflows`)}>Cancel</Button>
          {issues.length > 0 && definition.steps.length > 0 ? (
            <span className="dim">{issues.length} issue{issues.length === 1 ? "" : "s"} to fix first</span>
          ) : null}
        </div>
      </form>
    </div>
  )
}
