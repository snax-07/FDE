"use client"

import { useEffect, useState, type FormEvent } from "react"
import { ApiError } from "@/lib/api/errors"
import { useAuth } from "@/hooks/use-auth"
import { useRouter } from "next/navigation"

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)
}

export default function AuthScreen() {
  const router = useRouter()
  const { identity, isLoading, signIn, signUp } = useAuth()

  const [mode, setMode] = useState<"login" | "register">("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [tenantName, setTenantName] = useState("")
  const [industry, setIndustry] = useState("saas")
  const [error, setError] = useState("")
  const [successMessage, setSuccessMessage] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Redirect once session is confirmed
  useEffect(() => {
    if (!isLoading && identity) {
      router.replace("/v1/a/dashboard")
    }
  }, [identity, isLoading, router])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setSuccessMessage("")
    setIsSubmitting(true)

    try {
      if (mode === "register") {
        await signUp({
          tenantName: tenantName.trim(),
          email: email.trim().toLowerCase(),
          password,
          industry,
          isActive: true,
        })
        setSuccessMessage("Workspace created. Redirecting…")
      } else {
        await signIn({ email: email.trim().toLowerCase(), password })
      }
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.message : cause instanceof Error ? cause.message : "Authentication failed."
      setError(
        mode === "register"
          ? `Registration failed: ${message}`
          : message,
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  function changeMode(next: "login" | "register") {
    setMode(next)
    setError("")
    setSuccessMessage("")
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA]">
        <div className="text-[#555555] text-sm">Loading…</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111111] font-['Inter',sans-serif] flex items-center justify-center p-6 selection:bg-black selection:text-white">
      <main className="w-full max-w-md bg-white border border-[#E2E2E2] rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.06)] p-8 sm:p-10 relative overflow-hidden">
        {/* Logo */}
        <div className="flex items-center space-x-3 mb-8">
          <div className="w-10 h-10 rounded-xl bg-[#111111] text-white flex items-center justify-center font-bold tracking-wider shadow-sm">F</div>
          <div>
            <span className="font-bold text-base tracking-tight text-[#111111] block leading-none">ForgeOps</span>
            <span className="text-[10px] font-mono font-medium text-[#777777] uppercase tracking-wider">Control Plane</span>
          </div>
        </div>

        <div className="space-y-1.5 mb-6">
          <span className="text-[11px] font-bold tracking-widest uppercase text-[#666666]">
            {mode === "login" ? "Welcome Back" : "Create Workspace"}
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
            {mode === "login" ? "Sign in to your workspace" : "Create your workspace"}
          </h1>
          <p className="text-sm text-[#555555]">
            {mode === "login"
              ? "Sign in with your email and password."
              : "Your account will be created as the workspace owner."}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "register" && (
            <>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#333333]">Workspace name</span>
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={100}
                  minLength={2}
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  required
                  className="w-full px-4 py-3 bg-[#FAFAFA] border border-[#E0E0E0] rounded-2xl text-[#111111] text-sm focus:outline-none focus:border-[#111111] focus:bg-white transition-all shadow-xs"
                  placeholder="Acme Corp"
                />
                {tenantName && (
                  <span className="text-[11px] text-[#777777] font-mono">slug: {slugify(tenantName) || "…"}</span>
                )}
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#333333]">Industry</span>
                <select
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FAFAFA] border border-[#E0E0E0] rounded-2xl text-[#111111] text-sm focus:outline-none focus:border-[#111111] focus:bg-white transition-all shadow-xs"
                >
                  {["saas", "ecommerce", "logistics", "fintech", "healthcare", "other"].map((opt) => (
                    <option key={opt} value={opt}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</option>
                  ))}
                </select>
              </label>
            </>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#333333]">Email address</span>
            <input
              type="email"
              autoComplete="username"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 bg-[#FAFAFA] border border-[#E0E0E0] rounded-2xl text-[#111111] text-sm focus:outline-none focus:border-[#111111] focus:bg-white transition-all shadow-xs"
              placeholder="name@company.com"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#333333]">Password</span>
            <input
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : 1}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-3 bg-[#FAFAFA] border border-[#E0E0E0] rounded-2xl text-[#111111] text-sm focus:outline-none focus:border-[#111111] focus:bg-white transition-all shadow-xs"
              placeholder="••••••••••••"
            />
            {mode === "register" && <span className="text-[11px] text-[#777777] block">Use 8 or more characters.</span>}
          </label>

          {successMessage && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-700 text-sm font-medium" role="status">
              {successMessage}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 bg-[#111111] hover:bg-[#262626] text-white rounded-2xl font-medium text-sm shadow-md transition-all duration-200 flex items-center justify-center space-x-2 disabled:opacity-70 mt-2"
          >
            <span>{isSubmitting ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</span>
            <span>→</span>
          </button>
        </form>

        <div className="text-center pt-6">
          <p className="text-sm text-[#666666]">
            {mode === "login" ? "New to ForgeOps?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => changeMode(mode === "login" ? "register" : "login")}
              className="font-semibold text-[#111111] hover:underline focus:outline-none ml-1"
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
