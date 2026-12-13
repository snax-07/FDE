"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { api } from "@/lib/api/client"
import { ApiError, userMessage } from "@/lib/api/errors"
import { Button, Field } from "@/components/ui/primitives"
import { AuthHead, AuthResult } from "@/components/auth-card"

/** Target of the link in the reset email (APP_URL + /reset-password?token=). */
function Reset() {
  const router = useRouter()
  const token = useSearchParams().get("token")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)

  const mismatch = confirm.length > 0 && confirm !== password

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (mismatch) return
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      await api("/auth/password/reset", { method: "POST", body: { token, password } })
      setDone(true)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      setError(userMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!token) {
    return (
      <div className="login-card">
        <AuthResult
          icon="alert"
          tone="bad"
          title="This link is incomplete"
          actions={<Link href="/forgot-password" className="button large full-button">Request a new link</Link>}
        >
          Open the link from your email, or request a new one.
        </AuthResult>
      </div>
    )
  }

  if (done) {
    return (
      <div className="login-card">
        <AuthResult
          icon="checkCircle"
          tone="ok"
          title="Password changed"
          actions={<Button variant="primary" size="large" className="full-button" onClick={() => router.push("/login")}>Go to sign in</Button>}
        >
          Every other session was signed out. Use your new password to sign in.
        </AuthResult>
      </div>
    )
  }

  return (
    <div className="login-card">
      <AuthHead title="Choose a new password" intro="Setting a new password signs out every other session." />
      <form onSubmit={submit} noValidate>
        <Field label="New password" required hint="At least 12 characters." error={fieldErrors.password}>
          <input type="password" autoComplete="new-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </Field>
        <Field label="Confirm new password" required error={mismatch ? "The two passwords do not match." : undefined}>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        {error ? <p className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</p> : null}
        <Button type="submit" variant="primary" size="large" icon="key" loading={busy} className="full-button" disabled={mismatch || !password}>Set new password</Button>
      </form>
      <div className="login-footer"><Link href="/login">Back to sign in</Link></div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<div className="login-card" />}><Reset /></Suspense>
}
