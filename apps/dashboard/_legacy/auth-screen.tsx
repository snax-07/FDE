"use client"

import {useState, type FormEvent} from "react"
import {ApiError} from "@/lib/api/errors"
import {useTenantCreation} from "@/hooks/use-tenant-creation"
import type {LoginInput, RegisterInput} from "@/lib/services/auth-service"

type AuthScreenProps = {
  onPreview: () => void
  onSignIn: (input: LoginInput) => Promise<void>
  onSignUp: (input: RegisterInput) => Promise<void>
}

export default function AuthScreen({onPreview, onSignIn, onSignUp}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [tenantSlug, setTenantSlug] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const tenantForm = useTenantCreation()
  const [error, setError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setIsSubmitting(true)
    try {
      if (mode === "register") {
        await onSignUp({
          tenantName: tenantForm.tenantName.trim(),
          email: email.trim().toLowerCase(),
          password,
          industry: tenantForm.industry,
          isActive: tenantForm.isActive,
        })
      } else {
        await onSignIn({
          email: email.trim().toLowerCase(),
          password,
        })
      }
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof Error ? cause.message : "Authentication failed. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  function changeMode(nextMode: "login" | "register") {
    setMode(nextMode)
    setError("")
  }

  return (
    <main className="min-h-screen bg-[#FAFAFA] px-4 py-10 text-[#111111] antialiased sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="overflow-hidden rounded-[28px] border border-[#EAEAEA] bg-white shadow-[0_20px_60px_rgba(17,17,17,0.06)]">
          <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
            <aside className="hidden flex-col justify-between bg-[#F7F7F7] p-8 lg:flex">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111] text-sm font-bold text-white shadow-sm">F</div>
                <div>
                  <div className="text-lg font-semibold tracking-tight text-[#111111]">ForgeOps Cloud</div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A8A8A]">Control plane</div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E0E0E0] bg-white px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-[#444444]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  secure workspace access
                </div>

                <div className="space-y-4">
                  <h2 className="max-w-sm text-4xl font-bold tracking-tight text-[#111111] leading-[1.05]">Operate AI safely from one control plane.</h2>
                  <p className="max-w-md text-sm leading-6 text-[#555555]">
                    Standardize access, isolate tenants, and keep every AI action auditable across your environment.
                  </p>
                </div>

                <div className="space-y-3">
                  {[
                    "Tenant-aware authentication",
                    "Private connector routing",
                    "Role gated operations",
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-3 rounded-2xl border border-[#E7E7E7] bg-white px-4 py-3 text-sm text-[#333333] shadow-sm">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#111111] text-[10px] font-bold text-white">✓</span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A7A7A]">
                built for enterprise AI workflows
              </div>
            </aside>

            <section className="bg-white p-6 sm:p-8 lg:p-10">
              <div className="mb-8 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#111111] text-sm font-bold text-white">F</span>
                  <div className="text-left">
                    <div className="text-base font-semibold tracking-tight text-[#111111]">ForgeOps</div>
                    <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#8A8A8A]">workspace</div>
                  </div>
                </div>
                <div className="rounded-full border border-[#E5E5E5] bg-[#F8F8F8] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#666666]">
                  {mode === "login" ? "Welcome back" : "Create account"}
                </div>
              </div>

              <div className="mb-6">
                <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#666666]">
                  {mode === "login" ? "sign in" : "create workspace"}
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-[#111111] sm:text-[2.15rem]">
                  {mode === "login" ? "Sign in to your workspace" : "Create your workspace"}
                </h1>
                <p className="mt-3 text-sm leading-6 text-[#555555]">
                  {mode === "login"
                    ? "Sign in with your tenant, email, and password to continue."
                    : "Your account will be created as the workspace owner."}
                </p>
              </div>

              <form className="space-y-4" onSubmit={submit}>
                {mode === "register" && (
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-[#333333]">Workspace name</span>
                    <input
                      autoComplete="off"
                      maxLength={100}
                      minLength={2}
                      value={tenantForm.tenantName}
                      className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 text-sm text-[#111111] placeholder:text-[#7A7A7A] focus:border-[#111111] focus:outline-none focus:ring-4 focus:ring-[#EFEFEF]"
                      onChange={(event) => tenantForm.setTenantName(event.target.value)}
                      required
                    />
                  </label>
                )}

                {mode === "login" && (
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-[#333333]">Workspace slug</span>
                    <input
                      autoCapitalize="none"
                      autoComplete="organization"
                      maxLength={48}
                      minLength={2}
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      placeholder="workspace-slug"
                      value={tenantSlug}
                      className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 text-sm text-[#111111] placeholder:text-[#7A7A7A] focus:border-[#111111] focus:outline-none focus:ring-4 focus:ring-[#EFEFEF]"
                      onChange={(event) => setTenantSlug(event.target.value.toLowerCase())}
                      required
                    />
                  </label>
                )}

                {mode === "register" && (
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <label className="block">
                      <span className="mb-2 block text-sm font-medium text-[#333333]">Industry</span>
                      <select
                        value={tenantForm.industry}
                        onChange={(event) => tenantForm.setIndustry(event.target.value as "ecommerce" | "saas" | "logistics")}
                        className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none focus:ring-4 focus:ring-[#EFEFEF]"
                      >
                        {tenantForm.industries.map((option: string) => (
                          <option key={option} value={option}>
                            {option.charAt(0).toUpperCase() + option.slice(1)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 py-3 text-sm text-[#333333]">
                      <span className="font-medium">Active</span>
                      <input
                        type="checkbox"
                        checked={tenantForm.isActive}
                        onChange={(event) => tenantForm.setIsActive(event.target.checked)}
                        className="h-4 w-4 rounded border-[#D6D6D6] text-[#111111] focus:ring-[#111111]"
                      />
                    </label>
                  </div>
                )}

                {mode === "register" && (
                  <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 py-2 text-[11px] text-[#666666]">
                    Workspace slug is generated by the backend automatically from the workspace name.
                  </div>
                )}

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-[#333333]">Email</span>
                  <input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 text-sm text-[#111111] placeholder:text-[#7A7A7A] focus:border-[#111111] focus:outline-none focus:ring-4 focus:ring-[#EFEFEF]"
                    placeholder="name@company.com"
                  />
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-[#333333]">Password</span>
                  <input
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    minLength={mode === "register" ? 8 : 1}
                    maxLength={72}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F7F7] px-3.5 text-sm text-[#111111] placeholder:text-[#7A7A7A] focus:border-[#111111] focus:outline-none focus:ring-4 focus:ring-[#EFEFEF]"
                    placeholder="••••••••••••"
                  />
                </label>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#111111] px-4 py-3.5 text-sm font-medium text-white shadow-md transition-all duration-200 hover:bg-[#262626] disabled:opacity-70"
                >
                  <span>{isSubmitting ? "Please wait…" : mode === "login" ? "Sign in to workspace" : "Create account"}</span>
                  <span>→</span>
                </button>
              </form>

              <div className="mt-6 text-center text-sm text-[#666666]">
                {mode === "login" ? "New to ForgeOps?" : "Already have an account?"}{" "}
                <button
                  type="button"
                  onClick={() => changeMode(mode === "login" ? "register" : "login")}
                  className="font-semibold text-[#111111] hover:underline"
                >
                  {mode === "login" ? "Create an account" : "Sign in"}
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  )
}
