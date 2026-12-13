"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { api } from "@/lib/api/client"
import { ApiError, userMessage } from "@/lib/api/errors"
import { Button, Field } from "@/components/ui/primitives"
import { AuthHead, AuthResult } from "@/components/auth-card"

function RegisterForm() {
  const router = useRouter()
  const invitationToken = useSearchParams().get("invite")
  const [form, setForm] = useState({ email: "", password: "", displayName: "", tenantName: "", industry: "" })
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      await api("/auth/register", {
        method: "POST",
        body: {
          email: form.email,
          password: form.password,
          displayName: form.displayName || undefined,
          tenantName: invitationToken ? undefined : form.tenantName || undefined,
          industry: invitationToken ? undefined : form.industry || undefined,
          invitationToken: invitationToken ?? undefined,
        },
      })
      setDone(true)
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors)
      setError(userMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="login-card">
        <AuthResult
          icon="mail"
          title="Check your inbox"
          actions={
            <Button variant="primary" size="large" className="full-button" iconAfter="arrowRight" onClick={() => router.push("/login")}>
              Go to sign in
            </Button>
          }
        >
          {invitationToken
            ? "If this email can be registered, the account is ready and you have joined the workspace. Sign in to continue."
            : "If this email can be registered, the account is ready and your workspace has been created. Verify the address, then sign in."}
        </AuthResult>
      </div>
    )
  }

  return (
    <div className="login-card">
      <AuthHead title="Create your account" intro="Registering gives you an account and your first workspace in one step." />

      <form onSubmit={submit} noValidate>
        <Field label="Email" required error={fieldErrors.email}>
          <input type="email" autoComplete="email" required value={form.email} onChange={set("email")} aria-invalid={Boolean(fieldErrors.email)} />
        </Field>
        <Field label="Your name" error={fieldErrors.displayName}>
          <input type="text" autoComplete="name" value={form.displayName} onChange={set("displayName")} />
        </Field>
        <Field
          label="Password"
          required
          hint="At least 12 characters. Avoid anything containing your email name."
          error={fieldErrors.password}
        >
          <input type="password" autoComplete="new-password" required minLength={12} value={form.password} onChange={set("password")} aria-invalid={Boolean(fieldErrors.password)} />
        </Field>
        {invitationToken ? (
          <p className="dim" style={{ fontSize: "var(--t-sm)" }}>
            You are joining an existing workspace by invitation, so there is nothing to name here.
          </p>
        ) : (
          <>
            <Field label="Workspace name" hint="Leave blank if you were invited to an existing workspace." error={fieldErrors.tenantName}>
              <input type="text" value={form.tenantName} onChange={set("tenantName")} placeholder="Acme Operations" />
            </Field>
            <Field label="Industry" error={fieldErrors.industry}>
              <input type="text" value={form.industry} onChange={set("industry")} placeholder="Logistics" />
            </Field>
          </>
        )}

        {error ? <p className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</p> : null}

        <Button type="submit" variant="primary" size="large" loading={busy} className="login-submit full-button" iconAfter="arrowRight">
          {busy ? "Creating…" : "Create account"}
        </Button>
      </form>

      <div className="login-footer"><span className="dim">Already have an account?</span><Link href="/login">Sign in</Link></div>
    </div>
  )
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="login-card" />}>
      <RegisterForm />
    </Suspense>
  )
}
