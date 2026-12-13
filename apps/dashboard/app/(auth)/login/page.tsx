"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import { ApiError, userMessage } from "@/lib/api/errors"
import { rememberCsrfToken } from "@/lib/auth/csrf"
import { Button, Field } from "@/components/ui/primitives"
import { AuthHead } from "@/components/auth-card"
import { authKeys } from "@/features/auth"
import type { Me } from "@/features/auth"
function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const qc = useQueryClient()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  // Only ever follow an internal path, so ?next= cannot bounce someone offsite.
  const rawNext = params.get("next") ?? "/workspaces"
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/workspaces"

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      const result = await api<{ user: Me["user"]; csrfToken: string }>("/auth/login", {
        method: "POST",
        body: { email, password, mode: "cookie" },
      })
      rememberCsrfToken(result.csrfToken)
      await qc.invalidateQueries({ queryKey: authKeys.me() })
      router.replace(next)
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors)
        // The API answers identically for unknown account, wrong password and
        // locked account on purpose. Don't invent a more specific message.
        setError(err.code === "EMAIL_NOT_VERIFIED" ? "Verify your email address before signing in." : userMessage(err))
      } else {
        setError(userMessage(err))
      }
      setBusy(false)
    }
  }

  return (
    <div className="login-card">
      <AuthHead title="Sign in" intro="Your agents, connectors and runs — all in one control plane." />

      <form onSubmit={submit} noValidate>
        <Field label="Email" required error={fieldErrors.email}>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
          />
        </Field>
        <Field label="Password" required error={fieldErrors.password}>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
          />
        </Field>

        {error ? <p className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</p> : null}

        <Button type="submit" variant="primary" size="large" loading={busy} className="login-submit full-button" iconAfter="arrowRight">
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <div className="login-footer">
        <Link href="/forgot-password">Forgot your password?</Link>
        <span className="dim">No account? <Link href="/register">Create one</Link></span>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="login-card" />}>
      <LoginForm />
    </Suspense>
  )
}
