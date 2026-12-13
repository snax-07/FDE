"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useSession } from "@/hooks/use-session"
import { useCreateTenant, useTenants } from "@/features/tenant"
import { useDecideMyInvitation, useMyInvitations } from "@/features/auth"
import { Async, EmptyState, SkeletonCards } from "@/components/ui/states"
import { Badge, Button, Field, Modal, StatusBadge } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { dateTime, initials, number, slugify } from "@/lib/format"

export default function WorkspacesPage() {
  const router = useRouter()
  const toast = useToast()
  const { me, signOut } = useSession()
  const tenants = useTenants()
  const create = useCreateTenant()
  const invitations = useMyInvitations()
  const decide = useDecideMyInvitation()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [industry, setIndustry] = useState("")
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const canCreate = me?.canCreateTenants ?? false
  // The endpoint only ever returns invitations still open to this account.
  const pending = invitations.data ?? []

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setFieldErrors({})
    try {
      const tenant = await create.mutateAsync({ name, industry: industry || undefined })
      toast.show(`Workspace "${tenant.name}" created`)
      setOpen(false)
      setName("")
      setIndustry("")
      router.push(`/t/${tenant.id}`)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <div className="page-wrap narrow" style={{ paddingTop: 48 }}>
      <header className="page-heading">
        <div className="page-heading-row">
          <div>
            <div className="brand" style={{ margin: "0 0 18px" }}>
              <span className="brand-mark" aria-hidden>F</span>
              <span className="brand-copy"><strong>ForgeOps</strong><small>CONTROL PLANE</small></span>
            </div>
            <h1 className="display">Your workspaces</h1>
            <p>Signed in as {me?.user.email}. A workspace holds its own agents, connectors, members and audit trail — nothing crosses between them.</p>
          </div>
          <div className="page-actions">
            {canCreate ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>New workspace</Button> : null}
            <Button icon="logout" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </div>
      </header>

      {pending.length > 0 ? (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-heading">
            <strong>You have been invited</strong>
            <Badge tone="accent">{pending.length}</Badge>
          </div>
          {pending.map((i) => (
            <div className="activity-row" key={i.id}>
              <span className="activity-icon"><Icon name="mail" size={15} /></span>
              <span className="activity-copy">
                <strong>{i.tenant?.name ?? "A workspace"}</strong>
                <span>as {i.role?.name ?? "member"}{i.invitedBy ? ` · from ${i.invitedBy.displayName ?? i.invitedBy.email}` : ""} · expires {dateTime(i.expiresAt)}</span>
              </span>
              <span className="button-row">
                <Button
                  variant="primary"
                  size="compact"
                  icon="check"
                  loading={decide.isPending}
                  onClick={async () => {
                    try {
                      const r = await decide.mutateAsync({ id: i.id, decision: "accept" })
                      toast.show(`Joined ${r.tenantName ?? "the workspace"}.`)
                      if (r.tenantId) router.push(`/t/${r.tenantId}`)
                    } catch (err) {
                      toast.show(userMessage(err), "error")
                    }
                  }}
                >
                  Accept
                </Button>
                <Button
                  size="compact"
                  onClick={async () => {
                    try {
                      await decide.mutateAsync({ id: i.id, decision: "decline" })
                      toast.show("Invitation declined.")
                    } catch (err) {
                      toast.show(userMessage(err), "error")
                    }
                  }}
                >
                  Decline
                </Button>
              </span>
            </div>
          ))}
        </section>
      ) : null}

      <Async
        query={tenants}
        skeleton={<SkeletonCards count={2} />}
        empty={
          <section className="panel">
            <EmptyState
              icon="building"
              title="No workspaces yet"
              description={
                canCreate
                  ? "Create one to start building agents, or wait for an invitation from a colleague."
                  : "Your account cannot create workspaces. Ask an owner to invite you to theirs."
              }
              action={canCreate ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>Create a workspace</Button> : null}
            />
          </section>
        }
      >
        {(list) =>
          list.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="building"
                title="No workspaces yet"
                description={canCreate ? "Create one to start building agents." : "Ask an owner to invite you to theirs."}
                action={canCreate ? <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>Create a workspace</Button> : null}
              />
            </section>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {list.map((t) => (
                <Link key={t.id} href={`/t/${t.id}`} className="metric-card" style={{ padding: 18 }}>
                  <div className="row" style={{ gap: 14 }}>
                    <span className="ws-mark" style={{ height: 40, width: 40, fontSize: "var(--t-md)" }} aria-hidden>
                      {initials(t.name, "W")}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ fontSize: "var(--t-lg)" }}>{t.name}</strong>
                      <p className="dim" style={{ margin: "3px 0 0", fontSize: "var(--t-sm)" }}>
                        {t.role.name} · {number(t.memberCount)} {t.memberCount === 1 ? "member" : "members"} · {number(t.agentCount)} {t.agentCount === 1 ? "agent" : "agents"}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                    <span className="quick-arrow icon"><Icon name="chevronRight" size={17} /></span>
                  </div>
                </Link>
              ))}
            </div>
          )
        }
      </Async>

      <p className="dim" style={{ marginTop: 22, fontSize: "var(--t-sm)" }}>
        <Link href="/account" className="text-button">Your account<Icon name="arrowRight" size={13} /></Link>
      </p>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New workspace"
        description="A workspace holds its own agents, connectors, members and audit trail."
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="check" loading={create.isPending} onClick={submit}>Create</Button>
          </>
        }
      >
        <form onSubmit={submit} noValidate className="stack">
          <Field label="Name" required hint={name ? `URL slug: ${slugify(name) || "workspace"}` : undefined} error={fieldErrors.name}>
            <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus placeholder="Acme Operations" />
          </Field>
          <Field label="Industry" error={fieldErrors.industry}>
            <input value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={60} placeholder="Logistics" />
          </Field>
        </form>
      </Modal>
    </div>
  )
}
