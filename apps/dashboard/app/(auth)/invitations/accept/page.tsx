"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { useAcceptInvitationByToken, usePreviewInvitation } from "@/features/auth"
import { useMe } from "@/features/auth"
import { ApiError, userMessage } from "@/lib/api/errors"
import { Button } from "@/components/ui/primitives"
import { Spinner } from "@/components/ui/states"
import { AuthHead, AuthResult } from "@/components/auth-card"
import { Icon } from "@/components/ui/icons"
import { dateTime } from "@/lib/format"

/** Target of the link in the invitation email (APP_URL + /invitations/accept?token=). */
function Accept() {
  const router = useRouter()
  const token = useSearchParams().get("token")
  const preview = usePreviewInvitation(token)
  const me = useMe()
  const accept = useAcceptInvitationByToken()
  const [error, setError] = useState<string | null>(null)

  const signedIn = Boolean(me.data)
  const wrongAccount = signedIn && preview.data && me.data!.user.email.toLowerCase() !== preview.data.email.toLowerCase()

  if (!token) {
    return (
      <div className="login-card">
        <h2 style={{ fontSize: 17, margin: "0 0 8px" }}>This link is incomplete</h2>
        <p className="muted" style={{ marginTop: 0 }}>Open the link from your invitation email.</p>
      </div>
    )
  }

  if (preview.isPending) {
    return <div className="login-card" style={{ textAlign: "center" }}><Spinner /><p className="dim" style={{ marginTop: 14 }}>Checking the invitation…</p></div>
  }

  if (preview.isError) {
    return (
      <div className="login-card">
        <AuthResult icon="alert" tone="bad" title="This invitation is no longer valid">
          {preview.error instanceof ApiError ? preview.error.message : userMessage(preview.error)} It may have expired, been revoked, or already been used.
        </AuthResult>
        <div className="login-footer">
          <span className="dim">Ask whoever invited you to send a new one.</span>
          <Link href="/login">Sign in</Link>
        </div>
      </div>
    )
  }

  const invitation = preview.data!

  return (
    <div className="login-card">
      <AuthHead
        title={`Join ${invitation.tenant.name}`}
        intro={<>You were invited as <strong>{invitation.role.name}</strong>, to {invitation.email}. Valid until {dateTime(invitation.expiresAt)}.</>}
      />

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      {!signedIn ? (
        <>
          <p className="dim" style={{ marginBottom: 14 }}>Sign in or create an account with that address to accept.</p>
          <div className="stack" style={{ gap: 8 }}>
            <Link href={`/register?invite=${encodeURIComponent(token)}`} className="button primary large full-button">
              Create an account
            </Link>
            <Link href={`/login?next=${encodeURIComponent(`/invitations/accept?token=${token}`)}`} className="button large full-button">
              I already have an account
            </Link>
          </div>
        </>
      ) : wrongAccount ? (
        <div className="notice warn">
          <span className="icon"><Icon name="alert" size={16} /></span>
          <div>
            You are signed in as <strong>{me.data!.user.email}</strong>, but this invitation was sent to{" "}
            <strong>{invitation.email}</strong>. Sign out and sign in with that address.
          </div>
        </div>
      ) : (
        <Button
          variant="primary"
          size="large"
          iconAfter="arrowRight"
          className="full-button"
          loading={accept.isPending}
          onClick={async () => {
            setError(null)
            try {
              const result = await accept.mutateAsync(token)
              router.replace(`/t/${result.tenantId}`)
            } catch (err) {
              setError(userMessage(err))
            }
          }}
        >
          Accept and open {invitation.tenant.name}
        </Button>
      )}
    </div>
  )
}

export default function AcceptInvitationPage() {
  return <Suspense fallback={<div className="login-card" />}><Accept /></Suspense>
}
