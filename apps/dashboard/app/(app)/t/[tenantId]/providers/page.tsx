"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useDeleteProvider, useProviders, useSaveProvider, useTestProvider } from "@/features/providers"
import { type ProviderInput } from "@/features/providers"
import { useSecrets } from "@/features/providers"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, Field, Modal, Panel, Select, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { timeAgo } from "@/lib/format"
import type { Provider } from "@/features/providers"
const TYPES = [
  { value: "OPENAI", label: "OpenAI", needsKey: true, needsUrl: false },
  { value: "ANTHROPIC", label: "Anthropic", needsKey: true, needsUrl: false },
  { value: "AZURE_OPENAI", label: "Azure OpenAI", needsKey: true, needsUrl: true },
  { value: "OPENAI_COMPATIBLE", label: "OpenAI-compatible", needsKey: false, needsUrl: true },
  { value: "OLLAMA", label: "Ollama", needsKey: false, needsUrl: true },
] as const

export default function ProvidersPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const providers = useProviders(tenantId)
  const test = useTestProvider(tenantId)
  const remove = useDeleteProvider(tenantId)

  const [editing, setEditing] = useState<Provider | "new" | null>(null)
  const [deleting, setDeleting] = useState<Provider | null>(null)
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; latencyMs: number; models?: string[]; error?: string }>>({})
  const secrets = useSecrets(tenantId)

  const manage = can("PROVIDER_MANAGE" as never)

  return (
    <div className="page-wrap">
      <PageHeader
        title="Model providers"
        description="Where cloud agents get their tokens. Credentials are encrypted at rest and only ever decrypted at call time."
        actions={manage ? <Button variant="primary" icon="plus" onClick={() => setEditing("new")}>Add provider</Button> : null}
      />

      <Async query={providers} skeleton={<section className="panel"><SkeletonTable rows={3} cols={3} /></section>}>
        {(list) =>
          list.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="provider"
                title="No providers yet"
                description="A cloud agent needs a provider before it can be published. Add one, store its key, and test the connection before anything depends on it."
                action={manage ? <Button variant="primary" icon="plus" onClick={() => setEditing("new")}>Add provider</Button> : null}
              />
            </section>
          ) : (
            <div className="stack">
              {list.map((p) => {
                const result = testResult[p.id]
                const circuitOpen = p.circuitOpenUntil && new Date(p.circuitOpenUntil) > new Date()
                return (
                  <Panel key={p.id}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                      <div className="row" style={{ minWidth: 240, flex: 1, alignItems: "flex-start", gap: 13 }}>
                      <span className={`metric-icon ${p.status === "HEALTHY" ? "good" : p.status === "FAILING" ? "bad" : "muted"}`} style={{ height: 36, width: 36 }}>
                        <Icon name="provider" size={17} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="row-wrap" style={{ gap: 8 }}>
                          <strong style={{ fontSize: "var(--t-lg)" }}>{p.name}</strong>
                          <Badge tone="muted">{p.type.toLowerCase().replace(/_/g, " ")}</Badge>
                          <StatusBadge status={p.status} />
                          {p.isDefault ? <Badge tone="ok">default</Badge> : null}
                          {!p.isEnabled ? <Badge tone="bad">disabled</Badge> : null}
                          {circuitOpen ? <Badge tone="bad">circuit open</Badge> : null}
                        </div>
                        <p className="dim" style={{ margin: "7px 0 0", fontSize: "var(--t-sm)" }}>
                          <span className="mono">{p.defaultModel}</span>
                          {p.baseUrl ? <> · <span className="mono">{p.baseUrl}</span></> : null}
                          {p.hasCredential ? <> · key {p.credentialPreview ?? "stored"}</> : <> · no credential</>}
                        </p>
                        {p.lastError ? <p className="form-error" style={{ margin: "6px 0 0" }}>{p.lastError}</p> : null}
                        {p.lastCheckedAt ? <p className="dim" style={{ margin: "4px 0 0", fontSize: "var(--t-xs)" }}>Checked {timeAgo(p.lastCheckedAt)}</p> : null}
                        {result ? (
                          <p className={result.ok ? "dim" : "form-error"} style={{ margin: "8px 0 0" }}>
                            {result.ok ? `Reachable in ${result.latencyMs} ms${result.models?.length ? ` · ${result.models.length} models` : ""}` : result.error}
                          </p>
                        ) : null}
                      </div>
                      </div>
                      {manage ? (
                        <div className="button-row" style={{ alignItems: "flex-start" }}>
                          <Button
                            icon="zap"
                            loading={test.isPending && test.variables === p.id}
                            onClick={async () => {
                              try {
                                const r = await test.mutateAsync(p.id)
                                setTestResult((prev) => ({ ...prev, [p.id]: r }))
                                toast.show(r.ok ? "Provider reachable." : `Check failed: ${r.error}`, r.ok ? "ok" : "error")
                              } catch (err) {
                                toast.show(userMessage(err), "error")
                              }
                            }}
                          >
                            Test
                          </Button>
                          <Button icon="edit" onClick={() => setEditing(p)}>Edit</Button>
                          <Button variant="danger" icon="trash" onClick={() => setDeleting(p)}>Delete</Button>
                        </div>
                      ) : null}
                    </div>
                  </Panel>
                )
              })}
            </div>
          )
        }
      </Async>

      {can("SECRET_METADATA_READ" as never) && (secrets.data?.length ?? 0) > 0 ? (
        <>
        <div style={{ height: 14 }} />
        <Panel
          title="Stored credentials"
          icon="secret"
          description="Metadata only — values are never returned by any endpoint"
          flush
        >
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Used by</th><th scope="col">Key version</th><th scope="col">Last rotated</th></tr></thead>
              <tbody>
                {(secrets.data ?? []).map((sec) => (
                  <tr key={sec.id}>
                    <td><span className="cell-primary">{sec.name}</span>{sec.description ? <span className="cell-sub">{sec.description}</span> : null}</td>
                    <td><StatusBadge status={sec.status} /></td>
                    <td>{sec._count.modelProviders} provider(s)</td>
                    <td><Badge tone="muted">v{sec.encryptionKeyVersion}</Badge></td>
                    <td className="dim">{timeAgo(sec.rotatedAt ?? sec.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span className="row" style={{ gap: 8 }}>
              <span className="icon"><Icon name="shield" size={14} /></span>
              Encrypted with AES-256-GCM, bound to this workspace, decrypted only when a model is called.
            </span>
          </div>
        </Panel>
        </>
      ) : null}

      {editing ? (
        <ProviderForm
          tenantId={tenantId}
          provider={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(name) => { toast.show(`${name} saved.`); setEditing(null) }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        busy={remove.isPending}
        title={`Delete ${deleting?.name}?`}
        confirmLabel="Delete provider"
        description="The stored credential is revoked with it. Providers in use by a published agent cannot be deleted, and unpublished agent versions pointing at it will lose their provider."
        onConfirm={async () => {
          try {
            await remove.mutateAsync(deleting!.id)
            toast.show("Provider deleted.")
            setDeleting(null)
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />
    </div>
  )
}

function ProviderForm({ tenantId, provider, onClose, onSaved }: { tenantId: string; provider: Provider | null; onClose: () => void; onSaved: (name: string) => void }) {
  const save = useSaveProvider(tenantId, provider?.id)
  const [form, setForm] = useState({
    name: provider?.name ?? "",
    type: provider?.type ?? ("OPENAI" as Provider["type"]),
    baseUrl: provider?.baseUrl ?? "",
    apiKey: "",
    defaultModel: provider?.defaultModel ?? "",
    models: (provider?.models ?? []).join(", "),
    timeoutMs: provider?.timeoutMs ?? 60_000,
    isDefault: provider?.isDefault ?? false,
    isEnabled: provider?.isEnabled ?? true,
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const spec = TYPES.find((t) => t.value === form.type)!

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    const body: ProviderInput = {
      name: form.name.trim(),
      ...(provider ? {} : { type: form.type }),
      baseUrl: form.baseUrl.trim() || (provider ? null : undefined),
      ...(form.apiKey ? { apiKey: form.apiKey } : {}),
      defaultModel: form.defaultModel.trim(),
      models: form.models.split(",").map((m) => m.trim()).filter(Boolean),
      timeoutMs: form.timeoutMs,
      isDefault: form.isDefault,
      isEnabled: form.isEnabled,
    }
    try {
      const saved = await save.mutateAsync(body)
      onSaved(saved.name)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      setError(userMessage(err))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={provider ? `Edit ${provider.name}` : "Add model provider"}
      description={provider ? "Leave the key blank to keep the current credential." : undefined}
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" loading={save.isPending} onClick={submit}>Save</Button></>}
    >
      <form onSubmit={submit} noValidate className="stack">
        <Field label="Name" required error={fieldErrors.name}>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={60} autoFocus />
        </Field>

        {!provider ? (
          <Field label="Type" required hint="The type cannot be changed later.">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Provider["type"] })} chevron={false}>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
        ) : null}

        {spec.needsUrl || form.baseUrl ? (
          <Field
            label="Base URL"
            required={spec.needsUrl}
            hint="Must be https in production, and must not resolve to a private address."
            error={fieldErrors.baseUrl}
          >
            <input type="url" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} required={spec.needsUrl} placeholder="https://api.example.com/v1" />
          </Field>
        ) : null}

        <Field
          label={provider?.hasCredential ? "Replace API key" : "API key"}
          required={spec.needsKey && !provider?.hasCredential}
          hint={provider?.hasCredential ? "Leave blank to keep the existing key. Saving a new one rotates it." : "Stored encrypted; shown only as the last few characters afterwards."}
          error={fieldErrors.apiKey}
        >
          <input type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} required={spec.needsKey && !provider?.hasCredential} autoComplete="off" />
        </Field>

        <Field label="Default model" required error={fieldErrors.defaultModel}>
          <input value={form.defaultModel} onChange={(e) => setForm({ ...form, defaultModel: e.target.value })} required placeholder="gpt-4o-mini" />
        </Field>

        <Field label="Other models" hint="Comma separated. Offered when choosing a model for an agent.">
          <input value={form.models} onChange={(e) => setForm({ ...form, models: e.target.value })} />
        </Field>

        <Field label="Timeout (ms)">
          <input type="number" min={1000} max={300_000} value={form.timeoutMs} onChange={(e) => setForm({ ...form, timeoutMs: Number(e.target.value) })} />
        </Field>

        <div className="switch-row" style={{ display: "flex", gap: 18 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={form.isEnabled} onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })} />
            Enabled
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            Default for this workspace
          </label>
        </div>

        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  )
}
