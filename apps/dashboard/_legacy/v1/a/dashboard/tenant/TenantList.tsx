"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"
import { useSelectedTenant, useTenants, useCreateTenant } from "@/hooks/use-tenant"
import { roleInTenant } from "@/lib/auth/session"
import { ApiError } from "@/lib/api/errors"
import type { TenantIndustry } from "@/lib/services/tenant-service"

const INDUSTRIES: TenantIndustry[] = ["saas", "ecommerce", "logistics", "fintech", "healthcare", "other"]

export default function TenantList() {
  const router = useRouter()
  const { identity } = useAuth()
  const { selectedTenantId, setSelectedTenantId } = useSelectedTenant(identity?.defaultTenantId ?? undefined)

  const { data, isLoading, error, refetch } = useTenants({ enabled: !!identity })
  const tenants = data?.data ?? []

  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState("")
  const [industry, setIndustry] = useState<TenantIndustry>("saas")
  const [formError, setFormError] = useState("")

  const createMutation = useCreateTenant()

  const canCreate = identity
    ? identity.memberships.some((m) => m.role.key === "OWNER" || m.role.key === "ADMIN")
    : false

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) { setFormError("Tenant name is required."); return }
    setFormError("")

    try {
      const created = await createMutation.mutateAsync({ name: name.trim(), industry, isActive: true })
      setSelectedTenantId(created.id)
      router.push(`/dashboard/tenant/${encodeURIComponent(created.id)}`)
      setName("")
      setShowCreate(false)
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "Failed to create tenant.")
    }
  }

  function handleSelect(tenantId: string) {
    setSelectedTenantId(tenantId)
    router.push(`/dashboard/tenant/${encodeURIComponent(tenantId)}`)
  }

  if (!identity) {
    return <div style={{ padding: 24 }}>Sign in to access tenant switching.</div>
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 32 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 12, letterSpacing: 1.4, color: "#8b8b9d", textTransform: "uppercase" }}>Tenant workspace</div>
          <h1 style={{ margin: "8px 0 0", fontSize: 32 }}>Select a tenant</h1>
          {data && <div style={{ marginTop: 4, fontSize: 13, color: "#6b7280" }}>{data.meta.total} tenant{data.meta.total !== 1 ? "s" : ""}</div>}
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            style={{ padding: "10px 18px", borderRadius: 10, background: "#8b5cf6", color: "white", border: "none", cursor: "pointer" }}
          >
            {showCreate ? "Close" : "Create tenant"}
          </button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} style={{ display: "grid", gap: 12, padding: 20, border: "1px solid #2b2b38", borderRadius: 14, background: "#111827", marginBottom: 24 }}>
          <label style={{ display: "grid", gap: 8 }}>
            <span style={{ fontSize: 13, color: "#d1d5db" }}>Tenant name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Labs"
              maxLength={100}
              minLength={2}
              required
              style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid #3f3f4c", background: "#0f172a", color: "white" }}
            />
          </label>
          <label style={{ display: "grid", gap: 8 }}>
            <span style={{ fontSize: 13, color: "#d1d5db" }}>Industry</span>
            <select
              value={industry}
              onChange={(e) => setIndustry(e.target.value as TenantIndustry)}
              style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid #3f3f4c", background: "#0f172a", color: "white" }}
            >
              {INDUSTRIES.map((opt) => (
                <option key={opt} value={opt}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</option>
              ))}
            </select>
          </label>
          {formError && (
            <div style={{ padding: "10px 12px", borderRadius: 8, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.5)", color: "#fca5a5", fontSize: 13 }}>
              {formError}
            </div>
          )}
          <button
            type="submit"
            disabled={createMutation.isPending}
            style={{ padding: "12px 16px", borderRadius: 10, background: "#10b981", color: "#04130f", fontWeight: 700, border: "none", cursor: "pointer", opacity: createMutation.isPending ? 0.7 : 1 }}
          >
            {createMutation.isPending ? "Creating…" : "Create tenant"}
          </button>
        </form>
      )}

      {error && (
        <div style={{ padding: "12px 14px", borderRadius: 10, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.6)", color: "#fecaca", marginBottom: 12 }}>
          {error instanceof ApiError ? error.message : "Could not load tenants."}
          <button
            type="button"
            onClick={() => refetch()}
            style={{ marginLeft: 12, fontSize: 12, color: "#93c5fd", cursor: "pointer", background: "none", border: "none" }}
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div style={{ padding: 24, color: "#9ca3af" }}>Loading tenants…</div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {tenants.length === 0 && (
            <div style={{ padding: 24, color: "#6b7280", textAlign: "center" }}>No tenants yet.</div>
          )}
          {tenants.map((tenant) => {
            const isSelected = selectedTenantId === tenant.id
            const myRole = roleInTenant(identity, tenant.id) ?? tenant.role?.key ?? "MEMBER"
            return (
              <button
                key={tenant.id}
                type="button"
                onClick={() => handleSelect(tenant.id)}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", padding: 18, borderRadius: 14, border: isSelected ? "1px solid #8b5cf6" : "1px solid #2b2b38", background: isSelected ? "rgba(139,92,246,0.12)" : "#111827", color: "white", cursor: "pointer", textAlign: "left" }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 18 }}>{tenant.name}</div>
                  <div style={{ color: "#a1a1b3", marginTop: 4, fontSize: 13 }}>
                    {tenant.slug} · {tenant.industry ?? "—"}
                  </div>
                </div>
                <div style={{ display: "grid", justifyItems: "end", gap: 6 }}>
                  <span style={{ padding: "6px 10px", borderRadius: 999, background: isSelected ? "#8b5cf6" : "#1f2937", fontSize: 12, color: "#f3f4f6" }}>
                    {myRole}
                  </span>
                  <span style={{ fontSize: 12, color: tenant.status === "active" ? "#10b981" : "#9ca3af" }}>
                    {tenant.status}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
