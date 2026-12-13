"use client"

import Link from "next/link"
import { useState } from "react"
import { api } from "@/lib/api/client"
import { userMessage } from "@/lib/api/errors"
import { Button, Field } from "@/components/ui/primitives"
import { AuthHead, AuthResult } from "@/components/auth-card"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api("/auth/password/forgot", { method: "POST", body: { email } })
      setSent(true)
    } catch (err) {
      // A 429 is the one failure worth showing; everything else answers the
      // same whether or not the account exists.
      setError(userMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <div className="login-card">
        <AuthResult icon="mail" title="Check your inbox">
          If an account exists for {email}, reset instructions are on the way. The link is valid for one hour.
        </AuthResult>
        <div className="login-footer"><Link href="/login">Back to sign in</Link></div>
      </div>
    )
  }

  return (
    <div className="login-card">
      <AuthHead title="Reset your password" intro="We will email you a link. It is valid for one hour and can be used once." />
      <form onSubmit={submit} noValidate>
        <Field label="Email" required>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
        {error ? <p className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</p> : null}
        <Button type="submit" variant="primary" size="large" loading={busy} className="full-button" icon="mail">Send reset link</Button>
      </form>
      <div className="login-footer"><Link href="/login">Back to sign in</Link></div>
    </div>
  )
}
