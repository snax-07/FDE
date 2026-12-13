"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { use, useMemo, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useCreateAgent } from "@/features/agents"
import { useConnectors } from "@/features/connectors"
import { useProviders } from "@/features/providers"
import { type CreateAgentInput } from "@/features/agents"
import { Badge, Button, Field, Panel, Select } from "@/components/ui/primitives"
import { ErrorState, Loading } from "@/components/ui/states"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { slugify } from "@/lib/format"
import type { ExecutionTarget } from "@/features/shared"
const DEFAULT_POLICY = { maxConcurrentRuns: 2, timeoutMs: 120_000, maxInputChars: 20_000, maxOutputTokens: 1024, maxRetries: 2 }

export default function NewAgentPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const router = useRouter()
  const toast = useToast()
  const { can, ready } = usePermissions(tenantId)
  const providers = useProviders(tenantId)
  const connectors = useConnectors(tenantId, { pageSize: 100 })
  const create = useCreateAgent(tenantId)

  const [target, setTarget] = useState<ExecutionTarget>("CLOUD")
  const [form, setForm] = useState({
    name: "", description: "", connectorId: "", providerId: "", modelName: "", instructions: "", temperature: 0.2, capabilities: "",
  })
  const [policy, setPolicy] = useState(DEFAULT_POLICY)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const usableConnectors = useMemo(() => (connectors.data?.data ?? []).filter((c) => c.status !== "REVOKED"), [connectors.data])
  const enabledProviders = useMemo(() => (providers.data ?? []).filter((p) => p.isEnabled), [providers.data])
  const selectedProvider = enabledProviders.find((p) => p.id === form.providerId)
  const selectedConnector = usableConnectors.find((c) => c.id === form.connectorId)

  if (ready && !can("AGENT_CREATE")) {
    return (
      <div className="page-wrap">
        <section className="panel">
          <ErrorState error={new ApiError("Your role cannot create agents.", 403, "FORBIDDEN")} title="Not permitted" />
        </section>
      </div>
    )
  }

  // Each target has a hard prerequisite the server will reject without.
  const blocker =
    target === "CLOUD" && !providers.isPending && enabledProviders.length === 0
      ? { message: "No enabled model provider in this workspace.", href: `/t/${tenantId}/providers`, cta: "Add a provider" }
      : target === "EDGE" && !connectors.isPending && usableConnectors.length === 0
        ? { message: "No connector is enrolled in this workspace.", href: `/t/${tenantId}/connectors`, cta: "Enroll a connector" }
        : null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    const body: CreateAgentInput = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      executionTarget: target,
      connectorId: target === "EDGE" ? form.connectorId || null : null,
      capabilities: form.capabilities.split(",").map((c) => c.trim().toLowerCase()).filter(Boolean),
      executionPolicy: policy,
      config: {
        instructions: form.instructions.trim(),
        providerId: target === "CLOUD" ? form.providerId : form.providerId || null,
        modelName: form.modelName.trim(),
        temperature: form.temperature,
        changeNote: "Initial version",
      },
    }
    try {
      const agent = await create.mutateAsync(body)
      toast.show("Agent created as a draft. Publish a version to make it runnable.")
      router.push(`/t/${tenantId}/agents/${agent.id}`)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      setError(userMessage(err))
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        back={{ href: `/t/${tenantId}/agents`, label: "All agents" }}
        eyebrow="Create"
        title="New agent"
        description="This creates version 1 as a draft. Nothing runs until you publish it."
      />

      <form onSubmit={submit} noValidate>
        <div className="agent-builder-grid">
          <div className="stack">
            <Panel title="Basics" icon="agent">
              <div className="stack" style={{ gap: 14 }}>
                <Field label="Name" required error={fieldErrors.name} hint={form.name ? `Slug: ${slugify(form.name)}` : undefined}>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={80} autoFocus placeholder="Invoice triage" />
                </Field>
                <Field label="Description" error={fieldErrors.description}>
                  <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={500} placeholder="What this agent is for" />
                </Field>
                <Field label="Capabilities" hint="Comma separated lowercase tags — connectors advertise the same vocabulary" error={fieldErrors.capabilities}>
                  <input value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} placeholder="invoices, ocr" />
                </Field>
              </div>
            </Panel>

            <Panel title="Where it runs" icon="server">
              <div className="stack" style={{ gap: 14 }}>
                <div className="split-grid" style={{ gap: 10 }}>
                  {([
                    { id: "CLOUD" as const, icon: "provider" as const, label: "Cloud", copy: "ForgeOps calls the model provider for you." },
                    { id: "EDGE" as const, icon: "connector" as const, label: "Edge connector", copy: "A connector you run executes it inside your network." },
                  ]).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTarget(t.id)}
                      className="step-card"
                      style={{
                        cursor: "pointer", textAlign: "left",
                        borderColor: target === t.id ? "var(--accent)" : undefined,
                        boxShadow: target === t.id ? "var(--ring)" : undefined,
                      }}
                      aria-pressed={target === t.id}
                    >
                      <span className="step-n" style={target === t.id ? { background: "var(--accent-wash)", borderColor: "var(--accent-line)", color: "var(--accent)" } : undefined}>
                        <Icon name={t.icon} size={15} />
                      </span>
                      <span className="step-body">
                        <strong>{t.label}</strong>
                        <small className="dim">{t.copy}</small>
                      </span>
                    </button>
                  ))}
                </div>

                {blocker ? (
                  <div className="notice warn">
                    <span className="icon"><Icon name="alert" size={16} /></span>
                    <div>
                      <strong>{blocker.message}</strong>
                      <Link href={blocker.href} className="text-button">{blocker.cta}<Icon name="arrowRight" size={13} /></Link>
                    </div>
                  </div>
                ) : null}

                {target === "EDGE" ? (
                  connectors.isPending ? <Loading label="Loading connectors…" /> : (
                    <Field label="Connector" required error={fieldErrors.connectorId}>
                      <Select value={form.connectorId} onChange={(e) => setForm({ ...form, connectorId: e.target.value })} required chevron={false}>
                        <option value="">Select a connector…</option>
                        {usableConnectors.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.status.toLowerCase()}</option>)}
                      </Select>
                    </Field>
                  )
                ) : providers.isPending ? <Loading label="Loading providers…" /> : (
                  <Field label="Model provider" required error={fieldErrors["config.providerId"]}>
                    <Select
                      value={form.providerId}
                      chevron={false}
                      onChange={(e) => {
                        const p = enabledProviders.find((x) => x.id === e.target.value)
                        setForm({ ...form, providerId: e.target.value, modelName: p?.defaultModel ?? form.modelName })
                      }}
                      required
                    >
                      <option value="">Select a provider…</option>
                      {enabledProviders.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.type.toLowerCase()})</option>)}
                    </Select>
                  </Field>
                )}
              </div>
            </Panel>

            <Panel title="Version 1" icon="file" description="Immutable once created">
              <div className="stack" style={{ gap: 14 }}>
                <Field
                  label="Model"
                  required
                  hint={selectedProvider ? `Default for ${selectedProvider.name}: ${selectedProvider.defaultModel}` : undefined}
                  error={fieldErrors["config.modelName"]}
                >
                  {selectedProvider && selectedProvider.models.length > 0 ? (
                    <Select value={form.modelName} onChange={(e) => setForm({ ...form, modelName: e.target.value })} required chevron={false}>
                      {selectedProvider.models.map((m) => <option key={m} value={m}>{m}</option>)}
                    </Select>
                  ) : (
                    <input value={form.modelName} onChange={(e) => setForm({ ...form, modelName: e.target.value })} required placeholder="gpt-4o-mini" />
                  )}
                </Field>

                <Field
                  label="Instructions"
                  required
                  hint={`${form.instructions.length.toLocaleString()} / 20,000 characters`}
                  error={fieldErrors["config.instructions"]}
                >
                  <textarea
                    className="code"
                    value={form.instructions}
                    onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                    required
                    rows={10}
                    maxLength={20_000}
                    placeholder="You are a careful assistant that…"
                  />
                </Field>

                <Field label={`Temperature — ${form.temperature}`} hint="0 is deterministic, 2 is maximally random.">
                  <input type="range" min={0} max={2} step={0.1} value={form.temperature} onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })} />
                </Field>
              </div>
            </Panel>

            <Panel title="Execution policy" icon="settings" description="The server enforces every one of these">
              <div className="form-grid">
                {([
                  ["maxConcurrentRuns", "Max concurrent runs", 1, 50],
                  ["timeoutMs", "Timeout (ms)", 1000, 600_000],
                  ["maxInputChars", "Max input characters", 10, 200_000],
                  ["maxOutputTokens", "Max output tokens", 16, 32_000],
                  ["maxRetries", "Max retries", 0, 5],
                ] as const).map(([key, label, min, max]) => (
                  <Field key={key} label={label}>
                    <input type="number" min={min} max={max} value={policy[key]} onChange={(e) => setPolicy({ ...policy, [key]: Number(e.target.value) })} />
                  </Field>
                ))}
              </div>
            </Panel>

            {error ? <p className="form-error" role="alert">{error}</p> : null}

            <div className="button-row">
              <Button type="submit" variant="primary" icon="check" loading={create.isPending} disabled={Boolean(blocker)}>Create agent</Button>
              <Button onClick={() => router.push(`/t/${tenantId}/agents`)}>Cancel</Button>
            </div>
          </div>

          <Panel title="Preview" icon="eye" description="What will be created">
            <div className="stack" style={{ gap: 14 }}>
              <div className="preview-card">
                <span className="agent-avatar" style={{ height: 40, width: 40 }}><Icon name="agent" size={19} /></span>
                <h3>{form.name.trim() || "Untitled agent"}</h3>
                <p>{form.description.trim() || "No description yet"}</p>
              </div>
              <div>
                <div className="preview-detail"><span className="dim">Status</span><Badge tone="warn">draft</Badge></div>
                <div className="preview-detail"><span className="dim">Runs on</span><strong>{target === "CLOUD" ? "Cloud" : "Edge"}</strong></div>
                <div className="preview-detail">
                  <span className="dim">{target === "CLOUD" ? "Provider" : "Connector"}</span>
                  <strong>{target === "CLOUD" ? selectedProvider?.name ?? "—" : selectedConnector?.name ?? "—"}</strong>
                </div>
                <div className="preview-detail"><span className="dim">Model</span><strong className="mono">{form.modelName || "—"}</strong></div>
                <div className="preview-detail"><span className="dim">Temperature</span><strong>{form.temperature}</strong></div>
              </div>
              <div className="builder-warning">
                <span className="icon"><Icon name="info" size={16} /></span>
                <p>Creating is cheap and reversible. The agent will not accept runs until you publish version 1 from its page.</p>
              </div>
            </div>
          </Panel>
        </div>
      </form>
    </div>
  )
}
