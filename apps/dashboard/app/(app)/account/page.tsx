"use client"

import Link from "next/link"
import { useState } from "react"
import { useSession } from "@/hooks/use-session"
import { useChangePassword, useDecideMyInvitation, useLoginHistory, useMyInvitations, useRevokeOtherSessions, useRevokeSession, useSessions, useUpdateProfile } from "@/features/auth"
import { Async, EmptyState, ErrorState, SkeletonTable } from "@/components/ui/states"
import { Badge, Button, Field, Modal, Panel } from "@/components/ui/primitives"
import { PageHeader } from "@/components/app-shell"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { ApiError, userMessage } from "@/lib/api/errors"
import { dateTime, timeAgo } from "@/lib/format"

export default function AccountPage() {
  const toast = useToast()
  const { me, signOut } = useSession()
  const sessions = useSessions()
  const history = useLoginHistory()
  const invitations = useMyInvitations()
  const decide = useDecideMyInvitation()
  const updateProfile = useUpdateProfile()
  const changePassword = useChangePassword()
  const revokeSession = useRevokeSession()
  const revokeOthers = useRevokeOtherSessions()

  // null means "not edited yet", so the server value shows through without an
  // effect copying it into state on every change to `me`.
  const [typedName, setTypedName] = useState<string | null>(null)
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" })
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({})
  const [pwOpen, setPwOpen] = useState(false)

  const displayName = typedName ?? me?.user.displayName ?? ""
  const mismatch = pw.confirm.length > 0 && pw.confirm !== pw.newPassword

  return (
    <div className="page-wrap narrow" style={{ paddingTop: 40 }}>
      <PageHeader
        eyebrow="Account"
        title="Your account"
        description={
          <span className="row" style={{ gap: 8 }}>
            {me?.user.email}
            {me?.user.emailVerified ? <Badge tone="ok">verified</Badge> : <Badge tone="warn">unverified</Badge>}
          </span>
        }
        actions={
          <>
            <Link href="/workspaces" className="button"><Icon name="grid" size={15} />Workspaces</Link>
            <Button icon="logout" onClick={() => void signOut()}>Sign out</Button>
          </>
        }
      />

      {invitations.data && invitations.data.length > 0 ? (
        <>
        <Panel title="Invitations waiting for you" icon="mail" description={`${invitations.data.length} open`}>
          <div className="stack" style={{ gap: 12 }}>
            {invitations.data.map((i) => (
              <div key={i.id} className="row-wrap spread">
                <div>
                  <strong>{i.tenant.name}</strong>
                  <p className="dim" style={{ margin: "3px 0 0", fontSize: "var(--t-sm)" }}>
                    As {i.role.name} · invited by {i.invitedBy?.displayName ?? i.invitedBy?.email ?? "a member"} · expires {dateTime(i.expiresAt)}
                  </p>
                </div>
                <div className="button-row">
                  <Button
                    variant="primary"
                    icon="check"
                    loading={decide.isPending}
                    onClick={async () => {
                      try {
                        const r = await decide.mutateAsync({ id: i.id, decision: "accept" })
                        toast.show(`Joined ${r.tenantName ?? i.tenant.name}.`)
                      } catch (err) {
                        toast.show(userMessage(err), "error")
                      }
                    }}
                  >
                    Accept
                  </Button>
                  <Button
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
                </div>
              </div>
            ))}
          </div>
          {!me?.user.emailVerified ? (
            <div className="notice warn" style={{ marginTop: 14 }}>
              <span className="icon"><Icon name="mail" size={16} /></span>
              <div>Verify your email address first, or use the link in the invitation email directly.</div>
            </div>
          ) : null}
        </Panel>
        <div style={{ height: 14 }} />
        </>
      ) : null}

      <Panel title="Profile" icon="user">
        <form
          className="stack"
          style={{ gap: 14, maxWidth: 440 }}
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await updateProfile.mutateAsync(displayName)
              toast.show("Profile updated.")
            } catch (err) {
              toast.show(userMessage(err), "error")
            }
          }}
        >
          <Field label="Display name" required>
            <input value={displayName} onChange={(e) => setTypedName(e.target.value)} required minLength={1} maxLength={80} />
          </Field>
          <Field label="Email" hint="Changing your email is not supported yet.">
            <input value={me?.user.email ?? ""} disabled readOnly />
          </Field>
          <div className="button-row">
            <Button type="submit" variant="primary" icon="check" loading={updateProfile.isPending}>Save profile</Button>
            <Button icon="key" onClick={() => setPwOpen(true)}>Change password</Button>
          </div>
        </form>
      </Panel>

      <div style={{ height: 14 }} />
      <Panel
        title="Active sessions"
        icon="shield"
        description="Every browser and device currently signed in"
        flush
        action={<Button size="compact" icon="logout" loading={revokeOthers.isPending} onClick={async () => {
          try {
            const r = await revokeOthers.mutateAsync()
            toast.show(`${r.revoked} other session${r.revoked === 1 ? "" : "s"} signed out.`)
          } catch (err) {
            toast.show(userMessage(err), "error")
          }
        }}>Sign out everywhere else</Button>}
      >
        <Async query={sessions} skeleton={<SkeletonTable rows={3} cols={4} />}>
          {(list) =>
            list.length === 0 ? <EmptyState icon="shield" title="No active sessions" /> : (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Device</th><th scope="col">IP</th><th scope="col">Started</th><th scope="col">Last used</th><th scope="col" /></tr></thead>
                  <tbody>
                    {list.map((s) => (
                      <tr key={s.id}>
                        <td style={{ maxWidth: 300 }}>
                          <span className="cell-primary truncate" style={{ display: "block" }}>{s.userAgent ?? "Unknown device"}</span>
                          {s.current ? <Badge tone="ok">this device</Badge> : null}
                        </td>
                        <td className="dim mono">{s.ip ?? "—"}</td>
                        <td className="dim">{timeAgo(s.createdAt)}</td>
                        <td className="dim">{timeAgo(s.lastUsedAt)}</td>
                        <td>
                          <div className="row-actions">
                          {!s.current ? (
                            <Button
                              variant="danger"
                              size="compact"
                              onClick={async () => {
                                try {
                                  await revokeSession.mutateAsync(s.id)
                                  toast.show("Session signed out.")
                                } catch (err) {
                                  toast.show(userMessage(err), "error")
                                }
                              }}
                            >
                              Sign out
                            </Button>
                          ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Async>
      </Panel>

      <div style={{ height: 14 }} />
      <Panel title="Recent sign-in attempts" icon="history" description="Successful and failed, for this account" flush>
        {history.isPending ? <SkeletonTable rows={4} cols={4} /> : history.isError ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : (
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">When</th><th scope="col">Result</th><th scope="col">IP</th><th scope="col">Device</th></tr></thead>
              <tbody>
                {(history.data ?? []).map((a) => (
                  <tr key={a.id}>
                    <td className="dim">{dateTime(a.createdAt)}</td>
                    <td><Badge tone={a.success ? "ok" : "bad"}>{a.success ? "success" : a.reason.replace(/_/g, " ")}</Badge></td>
                    <td className="dim mono">{a.ip ?? "—"}</td>
                    <td className="dim truncate" style={{ maxWidth: 280 }}>{a.userAgent ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Change password"
        description="Every other session is signed out. This one stays active."
        actions={
          <>
            <Button onClick={() => setPwOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              icon="key"
              loading={changePassword.isPending}
              disabled={mismatch || !pw.currentPassword || !pw.newPassword}
              onClick={async () => {
                setPwErrors({})
                try {
                  await changePassword.mutateAsync({ currentPassword: pw.currentPassword, newPassword: pw.newPassword })
                  toast.show("Password changed. Other sessions were signed out.")
                  setPwOpen(false)
                  setPw({ currentPassword: "", newPassword: "", confirm: "" })
                } catch (err) {
                  if (err instanceof ApiError) setPwErrors(err.fieldErrors)
                  toast.show(userMessage(err), "error")
                }
              }}
            >
              Change password
            </Button>
          </>
        }
      >
        <div className="stack">
          <Field label="Current password" required error={pwErrors.currentPassword}>
            <input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
          </Field>
          <Field label="New password" required hint="At least 12 characters, and different from the current one." error={pwErrors.newPassword}>
            <input type="password" autoComplete="new-password" minLength={12} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
          </Field>
          <Field label="Confirm new password" required error={mismatch ? "The two passwords do not match." : undefined}>
            <input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
