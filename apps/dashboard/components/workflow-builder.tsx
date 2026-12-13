"use client"

import { useState } from "react"
import { Badge, Button, Field, Select } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import type { WorkflowDefinition, WorkflowStep } from "@/features/workflows"
import type { AgentListItem } from "@/features/agents"
/**
 * Step editor for a workflow definition.
 *
 * It mirrors the server's rules rather than discovering them through 422s: step
 * keys are lowercase identifiers and unique, and `{{steps.X.output}}` may only
 * name a step that runs *before* the one referencing it.
 */
export function WorkflowBuilder({
  definition, onChange, agents,
}: {
  definition: WorkflowDefinition
  onChange: (d: WorkflowDefinition) => void
  agents: AgentListItem[]
}) {
  const [open, setOpen] = useState<number | null>(0)
  const steps = definition.steps

  function update(index: number, patch: Partial<WorkflowStep>) {
    onChange({ steps: steps.map((s, i) => (i === index ? ({ ...s, ...patch } as WorkflowStep) : s)) })
  }

  function move(index: number, delta: number) {
    const next = [...steps]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange({ steps: next })
    setOpen(target)
  }

  function add(type: "agent" | "approval") {
    const used = new Set(steps.map((s) => s.key))
    let n = steps.length + 1
    while (used.has(`step_${n}`)) n++
    const key = `step_${n}`
    const step: WorkflowStep =
      type === "agent"
        ? { key, type: "agent", agentId: agents[0]?.id ?? "", prompt: "{{input.prompt}}" }
        : { key, type: "approval", title: "Approve before continuing", expiresInHours: 72 }
    onChange({ steps: [...steps, step] })
    setOpen(steps.length)
  }

  return (
    <div className="step-list">
      {steps.length === 0 ? (
        <div className="notice">
          <span className="icon"><Icon name="jobs" size={16} /></span>
          <div>No steps yet. A workflow needs at least one.</div>
        </div>
      ) : null}

      {steps.map((step, index) => {
        const issues = validateStep(step, index, steps, agents)
        const earlier = steps.slice(0, index).map((s) => s.key)
        return (
          <div key={index} className="panel quiet" style={{ borderColor: issues.length ? "var(--bad-line)" : undefined }}>
            <button
              type="button"
              onClick={() => setOpen(open === index ? null : index)}
              className="row"
              style={{ width: "100%", gap: 10, padding: 12, textAlign: "left" }}
              aria-expanded={open === index}
            >
              <span className="step-n" aria-hidden style={{ height: 24, width: 24, fontSize: "var(--t-xs)" }}>{index + 1}</span>
              <Badge tone={step.type === "agent" ? "muted" : "warn"}>{step.type}</Badge>
              <code className="mono">{step.key}</code>
              <span className="dim truncate" style={{ flex: 1 }}>
                {step.type === "agent" ? agents.find((a) => a.id === step.agentId)?.name ?? "No agent selected" : step.title}
              </span>
              {issues.length ? <Badge tone="bad">{issues.length} issue{issues.length === 1 ? "" : "s"}</Badge> : null}
            </button>

            {open === index ? (
              <div className="stack" style={{ padding: "0 12px 12px", gap: 12 }}>
                <div className="button-row">
                  <Button size="compact" icon="chevronUp" onClick={() => move(index, -1)} disabled={index === 0}>Move up</Button>
                  <Button size="compact" icon="chevronDown" onClick={() => move(index, 1)} disabled={index === steps.length - 1}>Move down</Button>
                  <Button size="compact" variant="danger" icon="trash" onClick={() => { onChange({ steps: steps.filter((_, i) => i !== index) }); setOpen(null) }}>Remove</Button>
                </div>

                <Field label="Step key" hint="Lowercase letters, digits and underscores. Used by later steps as {{steps.KEY.output}}.">
                  <input value={step.key} onChange={(e) => update(index, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} maxLength={40} />
                </Field>

                {step.type === "agent" ? (
                  <>
                    <Field label="Agent" required>
                      <Select value={step.agentId} onChange={(e) => update(index, { agentId: e.target.value })} chevron={false}>
                        <option value="">Select an agent…</option>
                        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </Select>
                    </Field>
                    <Field
                      label="Prompt"
                      required
                      hint={earlier.length ? `Available: {{input.prompt}}, ${earlier.map((k) => `{{steps.${k}.output}}`).join(", ")}` : "Available: {{input.prompt}}"}
                    >
                      <textarea value={step.prompt} onChange={(e) => update(index, { prompt: e.target.value })} rows={5} maxLength={20_000} className="code" />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field label="Title" required hint="Shown to whoever decides.">
                      <input value={step.title} onChange={(e) => update(index, { title: e.target.value })} maxLength={200} />
                    </Field>
                    <Field label="Description">
                      <textarea value={step.description ?? ""} onChange={(e) => update(index, { description: e.target.value })} rows={3} maxLength={2000} />
                    </Field>
                    <Field label="Expires after (hours)" hint="If nobody decides in time, the execution fails.">
                      <input type="number" min={1} max={720} value={step.expiresInHours} onChange={(e) => update(index, { expiresInHours: Number(e.target.value) })} />
                    </Field>
                  </>
                )}

                {issues.map((issue) => <p key={issue} className="form-error">{issue}</p>)}
              </div>
            ) : null}
          </div>
        )
      })}

      <div className="button-row" style={{ marginTop: 4 }}>
        <Button icon="agent" onClick={() => add("agent")} disabled={steps.length >= 20}>Add agent step</Button>
        <Button icon="approval" onClick={() => add("approval")} disabled={steps.length >= 20}>Add approval gate</Button>
        {steps.length >= 20 ? <span className="dim" style={{ alignSelf: "center" }}>20 steps is the maximum.</span> : null}
      </div>
    </div>
  )
}

/** The same checks the API applies, run locally so mistakes surface while typing. */
export function validateStep(step: WorkflowStep, index: number, steps: WorkflowStep[], agents: AgentListItem[]): string[] {
  const issues: string[] = []
  if (!/^[a-z][a-z0-9_]*$/.test(step.key)) issues.push("Step keys start with a letter and use lowercase letters, digits and underscores.")
  if (steps.some((s, i) => i !== index && s.key === step.key)) issues.push(`Another step already uses the key "${step.key}".`)

  if (step.type === "agent") {
    if (!step.agentId) issues.push("Choose an agent.")
    else if (!agents.some((a) => a.id === step.agentId)) issues.push("That agent is no longer available in this workspace.")
    if (!step.prompt.trim()) issues.push("The prompt cannot be empty.")
    const earlier = new Set(steps.slice(0, index).map((s) => s.key))
    for (const m of step.prompt.matchAll(/\{\{\s*steps\.([a-z0-9_]+)\.output\s*\}\}/g)) {
      if (m[1] === step.key) issues.push("A step cannot reference its own output.")
      else if (!earlier.has(m[1])) issues.push(`"${m[1]}" does not run before this step, so its output is not available yet.`)
    }
  } else if (!step.title.trim()) {
    issues.push("Give the approval a title.")
  }
  return issues
}

export function validateDefinition(definition: WorkflowDefinition, agents: AgentListItem[]): string[] {
  if (definition.steps.length === 0) return ["A workflow needs at least one step."]
  return definition.steps.flatMap((s, i) => validateStep(s, i, definition.steps, agents))
}
