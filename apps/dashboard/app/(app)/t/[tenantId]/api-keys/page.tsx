"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from "@/features/api-keys"
import { Async, EmptyState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, CopyButton, Field, Modal, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { dateTime, timeAgo } from "@/lib/format"
import { API_KEY_SCOPES, groupPermissions, permissionLabel, type Permission } from "@/lib/auth/permissions"
import type { ApiKey } from "@/features/api-keys"
export default function ApiKeysPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can, all } = usePermissions(tenantId)
  const keys = useApiKeys(tenantId)
  const create = useCreateApiKey(tenantId)
  const revoke = useRevokeApiKey(tenantId)

  const [open, setOpen] = useState(false)
  const [issued, setIssued] = useState<{ name: string; key: string } | null>(null)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  const [form, setForm] = useState({ name: "", expiresInDays: 90, scopes: new Set<Permission>() })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const canCreate = can("API_KEY_CREATE" as never)
  // You cannot grant a scope you do not hold; the server enforces this, and
  // hiding the rest keeps the picker honest.
  const grantable = API_KEY_SCOPES.filter((s) => all.has(s))

  function toggle(scope: Permission) {
    setForm((f) => {
      const next = new Set(f.scopes)
      if (next.has(scope)) next.delete(scope)
      else next.add(scope)
      return { ...f, scopes: next }
    })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setFieldErrors({})
    try {
      const result = await create.mutateAsync({ name: form.name.trim(), scopes: [...form.scopes], expiresInDays: form.expiresInDays })
      setOpen(false)
      setForm({ name: "", expiresInDays: 90, scopes: new Set() })
      setIssued({ name: result.name, key: result.key })
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        title="API keys"
        description="Programmatic access to this workspace. A key can never hold more than its creator does, and loses scopes if their role shrinks."
        actions={canCreate ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>New key</Button> : null}
      />

      <Async query={keys} skeleton={<section className="panel table-panel"><SkeletonTable rows={3} cols={5} /></section>}>
        {(list) =>
          list.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="key"
                title="No API keys"
                description="Create one to call this workspace from a script or service. The key is shown once and only its hash is stored."
                action={canCreate ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>New key</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Scopes</th><th scope="col">Created by</th><th scope="col">Last used</th><th scope="col">Expires</th><th scope="col" className="action-heading" /></tr></thead>
                  <tbody>
                    {list.map((k) => (
                      <tr key={k.id}>
                        <td>
                          <span className="cell-primary">{k.name}</span>
                          <span className="cell-sub mono">fo_…{k.prefix}…</span>
                        </td>
                        <td><StatusBadge status={k.status} /></td>
                        <td>
                          <details>
                            <summary style={{ cursor: "pointer" }} className="dim">{k.scopes.length} scopes</summary>
                            <div className="chip-row" style={{ gap: 4, marginTop: 8, maxWidth: 340 }}>
                              {k.scopes.map((s) => <Badge key={s} tone="muted">{permissionLabel(s)}</Badge>)}
                            </div>
                          </details>
                        </td>
                        <td className="dim">{k.createdBy.displayName ?? k.createdBy.email}</td>
                        <td className="dim">{k.lastUsedAt ? timeAgo(k.lastUsedAt) : "never"}</td>
                        <td className="dim">{k.expiresAt ? dateTime(k.expiresAt) : "—"}</td>
                        <td>
                          <div className="row-actions">
                            {k.status === "ACTIVE" && can("API_KEY_REVOKE" as never) ? (
                              <Button variant="danger" size="compact" icon="shield" onClick={() => setRevoking(k)}>Revoke</Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        }
      </Async>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        wide
        title="New API key"
        description="The key is shown once. Only its hash is stored."
        actions={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={create.isPending} onClick={submit} disabled={!form.name.trim() || form.scopes.size === 0}>Create key</Button></>}
      >
        <form onSubmit={submit} noValidate className="stack">
          <Field label="Name" required error={fieldErrors.name}>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={60} placeholder="CI pipeline" autoFocus />
          </Field>
          <Field label="Expires in (days)" required hint="The workspace may cap this; the server will say so if you exceed it." error={fieldErrors.expiresInDays}>
            <input type="number" min={1} max={365} value={form.expiresInDays} onChange={(e) => setForm({ ...form, expiresInDays: Number(e.target.value) })} required />
          </Field>

          <div>
            <span style={{ display: "block", marginBottom: 8, fontWeight: 600, fontSize: "var(--t-sm)" }}>
              Scopes <span className="required">*</span>
            </span>
            {grantable.length === 0 ? (
              <p className="dim">Your role holds no permissions that can be granted to a key.</p>
            ) : (
              <div className="stack" style={{ gap: 10, maxHeight: 340, overflowY: "auto", paddingRight: 6 }}>
                {groupPermissions(grantable).map((group) => (
                  <fieldset key={group.label} style={{ border: "1px solid var(--line)", borderRadius: "var(--r-sm)", padding: "10px 12px" }}>
                    <legend className="dim" style={{ padding: "0 6px", fontSize: "var(--t-xs)", fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>
                      {group.label}
                    </legend>
                    <div className="stack" style={{ gap: 2 }}>
                      {group.items.map((p) => (
                        <label key={p} className="switch-row" style={{ minHeight: 28, fontSize: "var(--t-sm)" }}>
                          <input type="checkbox" checked={form.scopes.has(p)} onChange={() => toggle(p)} />
                          {permissionLabel(p)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            )}
            <div className="notice info" style={{ marginTop: 10 }}>
              <span className="icon"><Icon name="info" size={16} /></span>
              <div>
                <strong>{form.scopes.size} selected</strong>
                Interactive-only permissions — member management, key management, secret reveal — can never be attached to a key.
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(issued)}
        onClose={() => setIssued(null)}
        wide
        title="Copy your key now"
        description="This is the only time it is shown."
        actions={<Button variant="primary" icon="check" onClick={() => setIssued(null)}>Done</Button>}
      >
        <div className="stack">
          <div className="token-reveal">
            <code>{issued?.key}</code>
            <CopyButton value={issued?.key ?? ""} compact />
          </div>
          <div className="notice warn">
            <span className="icon"><Icon name="shield" size={16} /></span>
            <div>Send it as <code>Authorization: Bearer &lt;key&gt;</code>. Only its hash is stored, so it cannot be shown again.</div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        busy={revoke.isPending}
        title={`Revoke ${revoking?.name}?`}
        confirmLabel="Revoke key"
        description={`Anything using this key stops working immediately, and this cannot be undone. Last used ${revoking?.lastUsedAt ? timeAgo(revoking.lastUsedAt) : "never"}.`}
        onConfirm={async () => {
          try {
            await revoke.mutateAsync(revoking!.id)
            toast.show("Key revoked.")
            setRevoking(null)
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />
    </div>
  )
}
