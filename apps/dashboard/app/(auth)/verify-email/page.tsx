"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useRef, useState } from "react"
import { api } from "@/lib/api/client"
import { userMessage } from "@/lib/api/errors"
import { Button, Field } from "@/components/ui/primitives"
import { Spinner } from "@/components/ui/states"
import { AuthHead, AuthResult } from "@/components/auth-card"
import { Icon } from "@/components/ui/icons"

/** Target of the link in the verification email (APP_URL + /verify-email?token=). */
function Verify() {
  const token = useSearchParams().get("token")
  const [state, setState] = useState<"checking" | "ok" | "failed">(token ? "checking" : "failed")
  const [error, setError] = useState<string | null>(token ? null : "This link is missing its token.")
  const [resendEmail, setResendEmail] = useState("")
  const [resent, setResent] = useState(false)
  const fired = useRef(false)

  useEffect(() => {
    // React 18+ mounts twice in development; the token is single use, so guard it.
    if (!token || fired.current) return
    fired.current = true
    api("/auth/verify-email", { method: "POST", body: { token } })
      .then(() => setState("ok"))
      .catch((err) => { setError(userMessage(err)); setState("failed") })
  }, [token])

  if (state === "checking") {
    return (
      <div className="login-card" style={{ textAlign: "center" }}>
        <Spinner />
        <p className="dim" style={{ marginTop: 14 }}>Verifying your email…</p>
      </div>
    )
  }

  if (state === "ok") {
    return (
      <div className="login-card">
        <AuthResult
          icon="checkCircle"
          tone="ok"
          title="Email verified"
          actions={<Link href="/login" className="button primary large full-button">Go to sign in</Link>}
        >
          Your address is confirmed. You can sign in now.
        </AuthResult>
      </div>
    )
  }

  return (
    <div className="login-card">
      <AuthHead title="This link did not work" />
      <p className="login-intro">{error} Verification links expire after 24 hours and can only be used once.</p>

      {resent ? (
        <div className="notice good">
          <span className="icon"><Icon name="mail" size={16} /></span>
          <div>If that address needs verifying, a new link is on its way.</div>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api("/auth/verify-email/resend", { method: "POST", body: { email: resendEmail } })
            } catch {
              // The endpoint is deliberately silent about whether the address
              // exists, so there is nothing useful to show either way.
            }
            setResent(true)
          }}
        >
          <Field label="Send a new link to" required>
            <input type="email" value={resendEmail} onChange={(e) => setResendEmail(e.target.value)} required />
          </Field>
          <Button type="submit" variant="primary" size="large" icon="mail" className="full-button">Resend verification</Button>
        </form>
      )}

      <div className="login-footer"><Link href="/login">Back to sign in</Link></div>
    </div>
  )
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<div className="login-card" />}><Verify /></Suspense>
}
