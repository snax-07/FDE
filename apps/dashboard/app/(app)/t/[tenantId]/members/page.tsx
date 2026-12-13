"use client"

import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useChangeMemberRole, useInvitations, useInviteMember, useMembers, useRemoveMember, useRevokeInvitation, useRoles } from "@/features/members"
import { Async, EmptyState, ErrorState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, ConfirmDialog, Field, Modal, Pagination, Panel, SearchInput, Select } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { initials, number } from "@/lib/format"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { dateTime, timeAgo } from "@/lib/format"
import { GRANTABLE_PERMISSIONS, groupPermissions, permissionLabel, type Permission } from "@/lib/auth/permissions"
import { useDeleteRole, useSaveRole } from "@/features/members"
import type { Member, Role } from "@/features/members"
export default function MembersPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const toast = useToast()
  const { can } = usePermissions(tenantId)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState("")

  const { all } = usePermissions(tenantId)
  const members = useMembers(tenantId, { page, pageSize: 25, q: q || undefined })
  const roles = useRoles(tenantId)
  const invitations = useInvitations(tenantId)
  const invite = useInviteMember(tenantId)
  const revokeInvite = useRevokeInvitation(tenantId)
  const changeRole = useChangeMemberRole(tenantId)
  const removeMember = useRemoveMember(tenantId)

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteForm, setInviteForm] = useState({ email: "", roleId: "" })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [removing, setRemoving] = useState<Member | null>(null)
  const [editingRole, setEditingRole] = useState<Role | "new" | null>(null)
  const [deletingRole, setDeletingRole] = useState<Role | null>(null)
  const deleteRole = useDeleteRole(tenantId)

  const canInvite = can("TENANT_MEMBER_INVITE" as never)
  const canUpdate = can("TENANT_MEMBER_UPDATE" as never)
  const canRemove = can("TENANT_MEMBER_REMOVE" as never)
  const canManageRoles = can("TENANT_ROLE_MANAGE" as never)

  const pendingInvites = (invitations.data ?? []).filter((i) => i.status === "PENDING")

  async function sendInvite(event: React.FormEvent) {
    event.preventDefault()
    setFieldErrors({})
    try {
      const created = await invite.mutateAsync({ email: inviteForm.email.trim(), roleId: inviteForm.roleId })
      toast.show(`Invitation sent to ${created.email}.`)
      setInviteOpen(false)
      setInviteForm({ email: "", roleId: "" })
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        title="People and roles"
        description="Who is in this workspace, what they can do, and who has been invited but has not joined yet."
        actions={canInvite ? <Button variant="primary" icon="mail" onClick={() => setInviteOpen(true)}>Invite someone</Button> : null}
      />

      {pendingInvites.length > 0 ? (
        <>
        <Panel
          title="Pending invitations"
          icon="mail"
          description={`${pendingInvites.length} person${pendingInvites.length === 1 ? "" : "s"} invited but not joined`}
          flush
        >
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Invited by</th><th scope="col">Expires</th><th scope="col" /></tr></thead>
              <tbody>
                {pendingInvites.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}{i.devAcceptUrl ? <> <a href={i.devAcceptUrl} className="text-button">dev link</a></> : null}</td>
                    <td><Badge tone="muted">{i.role.name}</Badge></td>
                    <td className="dim">{i.invitedBy?.displayName ?? i.invitedBy?.email ?? "—"}</td>
                    <td className="dim">{dateTime(i.expiresAt)}</td>
                    <td><div className="row-actions">
                      {canInvite ? (
                        <Button
                          size="compact"
                          icon="x"
                          onClick={async () => {
                            try {
                              await revokeInvite.mutateAsync(i.id)
                              toast.show("Invitation revoked.")
                            } catch (err) {
                              toast.show(userMessage(err), "error")
                            }
                          }}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <div style={{ height: 14 }} />
        </>
      ) : null}

      <div className="records-toolbar">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search by name or email…" />
        <span className="result-count">{members.data ? `${number(members.data.meta.total)} member${members.data.meta.total === 1 ? "" : "s"}` : ""}</span>
      </div>

      <Async query={members} skeleton={<section className="panel table-panel"><SkeletonTable rows={5} cols={4} /></section>}>
        {(result) =>
          result.data.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon={q ? "search" : "members"}
                title={q ? "No members match" : "No members"}
                description={q ? "Nothing in this workspace matches that search." : "Invite someone to get started."}
                action={canInvite && !q ? <Button variant="primary" icon="mail" onClick={() => setInviteOpen(true)}>Invite someone</Button> : null}
              />
            </section>
          ) : (
            <section className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Last seen</th><th scope="col" /></tr></thead>
                  <tbody>
                    {result.data.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <div className="row" style={{ gap: 11 }}>
                            <span className="avatar" aria-hidden>{initials(m.user.displayName ?? m.user.email)}</span>
                            <div style={{ minWidth: 0 }}>
                              <span className="cell-primary row" style={{ gap: 7 }}>
                                {m.user.displayName ?? m.user.email}
                                {m.isYou ? <Badge tone="accent">you</Badge> : null}
                              </span>
                              {m.user.displayName ? <span className="cell-sub">{m.user.email}</span> : null}
                            </div>
                          </div>
                        </td>
                        <td>
                          {canUpdate && !m.isYou ? (
                            <Select
                              chevron={false}
                              value={m.role.id}
                              onChange={async (e) => {
                                try {
                                  await changeRole.mutateAsync({ membershipId: m.id, roleId: e.target.value })
                                  toast.show(`${m.user.email} role updated.`)
                                } catch (err) {
                                  toast.show(userMessage(err), "error")
                                }
                              }}
                            >
                              {(roles.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                            </Select>
                          ) : (
                            <Badge tone="muted">{m.role.name}</Badge>
                          )}
                        </td>
                        <td className="dim">{timeAgo(m.joinedAt)}</td>
                        <td className="dim">{timeAgo(m.user.lastLoginAt)}</td>
                        <td>
                          <div className="row-actions">
                            {(canRemove || m.isYou) ? (
                              <Button variant="danger" size="compact" icon={m.isYou ? "logout" : "trash"} onClick={() => setRemoving(m)}>
                                {m.isYou ? "Leave" : "Remove"}
                              </Button>
                            ) : null}
                          </div>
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

      <div style={{ height: 14 }} />
      <Panel
        title="Roles"
        icon="shield"
        description="A role is a named set of permissions. The server is what enforces them."
        action={canManageRoles ? <Button size="compact" icon="plus" onClick={() => setEditingRole("new")}>New role</Button> : null}
      >
        {roles.isPending ? <SkeletonTable rows={3} cols={2} /> : roles.isError ? <ErrorState error={roles.error} onRetry={() => void roles.refetch()} /> : (
          <div className="stack" style={{ gap: 10 }}>
            {(roles.data ?? []).map((r) => (
              <details key={r.id} className="step-card" style={{ display: "block" }}>
                <summary className="row-wrap" style={{ cursor: "pointer", gap: 9 }}>
                  <strong>{r.name}</strong>
                  {r.isSystem ? <Badge tone="muted">system</Badge> : <Badge tone="accent">custom</Badge>}
                  <span className="dim" style={{ fontSize: "var(--t-sm)" }}>
                    {r.memberCount} {r.memberCount === 1 ? "member" : "members"} · {r.permissions.length} permissions
                  </span>
                </summary>
                {r.description ? <p className="dim" style={{ fontSize: "var(--t-sm)", marginTop: 8 }}>{r.description}</p> : null}
                <div className="chip-row" style={{ gap: 5, marginTop: 10 }}>
                  {r.permissions.map((p) => <Badge key={p} tone="muted">{permissionLabel(p)}</Badge>)}
                </div>
                {canManageRoles && !r.isSystem ? (
                  <div className="button-row" style={{ marginTop: 12 }}>
                    <Button size="compact" icon="edit" onClick={() => setEditingRole(r)}>Edit</Button>
                    <Button size="compact" variant="danger" icon="trash" onClick={() => setDeletingRole(r)}>Delete</Button>
                  </div>
                ) : r.isSystem ? (
                  <p className="dim" style={{ margin: "12px 0 0", fontSize: "var(--t-xs)" }}>
                    System roles cannot be changed. Create a custom role instead.
                  </p>
                ) : null}
              </details>
            ))}
          </div>
        )}
      </Panel>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite someone"
        description="They receive an email with a single-use link. You can only grant a role whose permissions you hold yourself."
        actions={<><Button onClick={() => setInviteOpen(false)}>Cancel</Button><Button variant="primary" icon="send" loading={invite.isPending} onClick={sendInvite} disabled={!inviteForm.email || !inviteForm.roleId}>Send invitation</Button></>}
      >
        <form onSubmit={sendInvite} noValidate className="stack">
          <Field label="Email" required error={fieldErrors.email}>
            <input type="email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} required autoFocus />
          </Field>
          <Field label="Role" required error={fieldErrors.roleId}>
            <Select value={inviteForm.roleId} onChange={(e) => setInviteForm({ ...inviteForm, roleId: e.target.value })} required chevron={false}>
              <option value="">Select a role…</option>
              {(roles.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        </form>
      </Modal>

      {editingRole ? (
        <RoleEditor
          tenantId={tenantId}
          role={editingRole === "new" ? null : editingRole}
          holding={all}
          onClose={() => setEditingRole(null)}
          onSaved={(name) => { toast.show(`Role "${name}" saved.`); setEditingRole(null) }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingRole)}
        onClose={() => setDeletingRole(null)}
        busy={deleteRole.isPending}
        title={`Delete the ${deletingRole?.name} role?`}
        confirmLabel="Delete role"
        description={`Members and pending invitations must be moved to another role first — ${deletingRole?.memberCount ?? 0} member(s) currently hold it.`}
        onConfirm={async () => {
          try {
            await deleteRole.mutateAsync(deletingRole!.id)
            toast.show("Role deleted.")
            setDeletingRole(null)
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        busy={removeMember.isPending}
        title={removing?.isYou ? "Leave this workspace?" : `Remove ${removing?.user.displayName ?? removing?.user.email}?`}
        confirmLabel={removing?.isYou ? "Leave workspace" : "Remove member"}
        description={
          removing?.isYou
            ? "You lose access immediately and an owner has to invite you back. A workspace must keep at least one owner, so the last owner cannot leave."
            : "They lose access immediately, and any API keys they created stop working."
        }
        onConfirm={async () => {
          try {
            await removeMember.mutateAsync(removing!.id)
            toast.show(removing!.isYou ? "You left the workspace." : "Member removed.")
            setRemoving(null)
            // A full load, not a client navigation: the membership this whole
            // route tree is built on no longer exists, so the cached queries
            // and the tenant layout above us both have to go.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate hard reload
            if (removing!.isYou) window.location.assign("/workspaces")
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}
      />
    </div>
  )
}

/**
 * Custom role editor. Only permissions the caller holds are offered — the API
 * refuses to grant anything beyond that, and TENANT_DELETE is reserved for
 * Owner, so neither is shown as a choice that would simply fail.
 */
function RoleEditor({
  tenantId, role, holding, onClose, onSaved,
}: {
  tenantId: string
  role: Role | null
  holding: ReadonlySet<string>
  onClose: () => void
  onSaved: (name: string) => void
}) {
  const save = useSaveRole(tenantId, role?.id)
  const [name, setName] = useState(role?.name ?? "")
  const [description, setDescription] = useState(role?.description ?? "")
  const [selected, setSelected] = useState<Set<string>>(new Set(role?.permissions ?? []))
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const offerable = GRANTABLE_PERMISSIONS.filter((p) => holding.has(p) && p !== "TENANT_DELETE") as Permission[]

  function toggle(p: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(p)) next.delete(p)
      else next.add(p)
      return next
    })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    try {
      const saved = await save.mutateAsync({ name: name.trim(), description: description.trim() || undefined, permissions: [...selected] })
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
      title={role ? `Edit ${role.name}` : "New role"}
      description="A role can only hold permissions you hold yourself."
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" loading={save.isPending} onClick={submit} disabled={!name.trim() || selected.size === 0}>Save role</Button></>}
    >
      <form onSubmit={submit} noValidate className="stack">
        <Field label="Name" required error={fieldErrors.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoFocus />
        </Field>
        <Field label="Description" error={fieldErrors.description}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
        </Field>

        <div>
          <span style={{ display: "block", marginBottom: 8, fontWeight: 600, fontSize: "var(--t-sm)" }}>
            Permissions <span className="required">*</span>
          </span>
          <div className="stack" style={{ gap: 10, maxHeight: 340, overflowY: "auto", paddingRight: 6 }}>
            {groupPermissions(offerable).map((group) => (
              <fieldset key={group.label} style={{ border: "1px solid var(--line)", borderRadius: "var(--r-sm)", padding: "10px 12px" }}>
                <legend className="dim" style={{ padding: "0 6px", fontSize: "var(--t-xs)", fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>
                  {group.label}
                </legend>
                <div className="stack" style={{ gap: 2 }}>
                  {group.items.map((p) => (
                    <label key={p} className="switch-row" style={{ minHeight: 28, fontSize: "var(--t-sm)" }}>
                      <input type="checkbox" checked={selected.has(p)} onChange={() => toggle(p)} />
                      {permissionLabel(p)}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <div className="notice info" style={{ marginTop: 10 }}>
            <span className="icon"><Icon name="info" size={16} /></span>
            <div>
              <strong>{selected.size} selected</strong>
              Deleting the workspace stays reserved for the Owner role and is never offered here.
            </div>
          </div>
        </div>

        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  )
}
