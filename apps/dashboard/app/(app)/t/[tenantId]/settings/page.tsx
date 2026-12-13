"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useTenantSettings, useUpdateSettings, useUpdateTenant } from "@/features/tenant"
import { useTenantLifecycle } from "@/features/tenant"
import { ErrorState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, Field, Panel } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { permissionLabel } from "@/lib/auth/permissions"

export default function SettingsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { tenant, can, all } = usePermissions(tenantId)
  const settings = useTenantSettings(tenantId)
  const updateSettings = useUpdateSettings(tenantId)
  const updateTenant = useUpdateTenant(tenantId)

  // null until the user types: the server value is what shows until then, so no
  // effect has to copy it in.
  const [edited, setEdited] = useState<{ name: string; description: string; industry: string } | null>(null)
  const [draft, setDraft] = useState<Record<string, number>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const lifecycle = useTenantLifecycle(tenantId)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [confirmSlug, setConfirmSlug] = useState("")

  const profile = edited ?? { name: tenant?.name ?? "", description: tenant?.description ?? "", industry: tenant?.industry ?? "" }
  const setProfile = setEdited

  const canEditProfile = can("TENANT_UPDATE" as never)
  const canEditSettings = can("TENANT_SETTINGS_MANAGE" as never)

  const dirty = settings.data ? Object.entries(draft).some(([k, v]) => settings.data![k]?.value !== v) : false

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault()
    setFieldErrors({})
    try {
      await updateTenant.mutateAsync({ name: profile.name, description: profile.description || null, industry: profile.industry || null })
      toast.show("Workspace updated.")
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      toast.show(userMessage(err), "error")
    }
  }

  async function saveSettings() {
    const changed: Record<string, number> = {}
    for (const [k, v] of Object.entries(draft)) if (settings.data?.[k]?.value !== v) changed[k] = v
    try {
      await updateSettings.mutateAsync(changed)
      toast.show("Settings saved.")
    } catch (err) {
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        title="Settings"
        description="Workspace profile, execution limits and what your role can do here. Account-level settings live under your account."
      />

      <Panel title="Workspace" icon="building" description="How this workspace is named and described">
        <form onSubmit={saveProfile} className="stack" style={{ gap: 14, maxWidth: 560 }}>
          <Field label="Name" required error={fieldErrors.name}>
            <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} disabled={!canEditProfile} required minLength={2} maxLength={80} />
          </Field>
          <Field label="Description" error={fieldErrors.description}>
            <input value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })} disabled={!canEditProfile} maxLength={500} />
          </Field>
          <Field label="Industry" error={fieldErrors.industry}>
            <input value={profile.industry} onChange={(e) => setProfile({ ...profile, industry: e.target.value })} disabled={!canEditProfile} maxLength={60} />
          </Field>
          <Field label="Slug" hint="Fixed once the workspace is created.">
            <input value={tenant?.slug ?? ""} disabled readOnly />
          </Field>
          {canEditProfile ? (
            <div><Button type="submit" variant="primary" icon="check" loading={updateTenant.isPending}>Save workspace</Button></div>
          ) : (
            <p className="dim">Your role cannot change the workspace profile.</p>
          )}
        </form>
      </Panel>

      <div style={{ height: 14 }} />
      <Panel
        title="Execution limits"
        icon="settings"
        description="Enforced by the server on every run in this workspace"
        action={canEditSettings && dirty ? <Button variant="primary" size="compact" icon="check" loading={updateSettings.isPending} onClick={saveSettings}>Save changes</Button> : null}
      >
        {settings.isPending ? (
          <SkeletonTable rows={4} cols={2} />
        ) : settings.isError ? (
          <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
        ) : (
          <div className="stack" style={{ gap: 16 }}>
            {Object.entries(settings.data ?? {}).map(([key, setting]) => (
              <div key={key} className="form-field">
                <label className="row spread" style={{ gap: 16 }}>
                  <span className="row" style={{ gap: 8 }}>
                    <code className="mono">{key}</code>
                    {setting.overridden ? <Badge tone="warn">overridden</Badge> : null}
                  </span>
                  <input
                    type="number"
                    value={draft[key] ?? setting.value}
                    onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                    disabled={!canEditSettings}
                    style={{ width: 150 }}
                  />
                </label>
                <small>{setting.description} · default {setting.default.toLocaleString()}</small>
              </div>
            ))}
            {!canEditSettings ? <p className="dim">Your role cannot change these.</p> : null}
          </div>
        )}
      </Panel>

      {can("TENANT_DELETE" as never) ? (
        <>
        <div style={{ height: 14 }} />
        <Panel title="Danger zone" icon="alert">
          <div className="stack">
            {tenant?.status === "ARCHIVED" ? (
              <>
                <div className="notice warn">
                  <span className="icon"><Icon name="archive" size={16} /></span>
                  <div>
                    <strong>This workspace is archived</strong>
                    Its connectors are revoked and its agents cannot run.
                  </div>
                </div>
                <Button
                  icon="refresh"
                  loading={lifecycle.isPending}
                  onClick={async () => {
                    try {
                      await lifecycle.mutateAsync({ action: "restore" })
                      toast.show("Workspace restored. Connectors stay revoked and must be re-enrolled.")
                    } catch (err) {
                      toast.show(userMessage(err), "error")
                    }
                  }}
                >
                  Restore workspace
                </Button>
              </>
            ) : (
              <>
                <div className="notice bad">
                  <span className="icon"><Icon name="alert" size={16} /></span>
                  <div>
                    <strong>Archiving stops everything in this workspace</strong>
                    API keys are revoked, connectors are revoked, and queued runs and jobs are cancelled. An owner can
                    restore it afterwards, but connectors must be enrolled again.
                  </div>
                </div>
                <div><Button variant="danger" icon="archive" onClick={() => setArchiveOpen(true)}>Archive workspace</Button></div>
              </>
            )}
          </div>
        </Panel>
        </>
      ) : null}

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => { setArchiveOpen(false); setConfirmSlug("") }}
        busy={lifecycle.isPending}
        title={`Archive ${tenant?.name}?`}
        confirmLabel="Archive workspace"
        phrase={tenant?.slug}
        description="API keys and connectors are revoked, and queued runs and jobs are cancelled. An owner can restore the workspace, but every connector has to be enrolled again."
        onConfirm={async () => {
          try {
            await lifecycle.mutateAsync({ action: "archive", confirmSlug: tenant?.slug ?? confirmSlug })
            toast.show("Workspace archived.")
            setArchiveOpen(false)
            setConfirmSlug("")
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />

      <div style={{ height: 14 }} />
      <Panel
        title="Your access"
        icon="shield"
        description={`Role ${tenant?.role?.name ?? "—"} · ${all.size} permission${all.size === 1 ? "" : "s"} in this workspace`}
      >
        <div className="chip-row">
          {[...all].sort().map((p) => <Badge key={p} tone="muted">{permissionLabel(p)}</Badge>)}
        </div>
        <p className="dim" style={{ marginTop: 14, fontSize: "var(--t-sm)" }}>
          The dashboard only hides what you cannot use. The server is what enforces it on every request.
        </p>
      </Panel>
    </div>
  )
}
