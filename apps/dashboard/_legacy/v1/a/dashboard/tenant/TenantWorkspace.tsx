"use client"

import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"
import { useSelectedTenant, useTenant, useTenantOverview } from "@/hooks/use-tenant"
import { roleInTenant } from "@/lib/auth/session"
import type { Tenant } from "@/lib/api/types"

const sections = [
  { key: "overview", label: "Overview" },
  { key: "agents", label: "Agents" },
  { key: "connectors", label: "Connectors" },
  { key: "workflows", label: "Workflows" },
  { key: "members", label: "Members" },
  { key: "api-keys", label: "API Keys" },
  { key: "audit", label: "Audit" },
  { key: "settings", label: "Settings" },
] as const

type Section = (typeof sections)[number]["key"]

export default function TenantWorkspace({ tenantId, section }: { tenantId?: string; section?: string }) {
  const router = useRouter()
  const { identity, isLoading: authLoading } = useAuth()
  const { selectedTenantId, setSelectedTenantId } = useSelectedTenant(identity?.defaultTenantId ?? undefined)

  const activeTenantId = tenantId ?? selectedTenantId ?? identity?.defaultTenantId ?? ""
  const activeSection = (sections.find((s) => s.key === section)?.key ?? "overview") as Section

  const { data: tenant, isLoading: tenantLoading, error: tenantError } = useTenant(activeTenantId || null)
  const { data: overview } = useTenantOverview(activeTenantId || null)

  const role = identity ? (roleInTenant(identity, activeTenantId) ?? "MEMBER") : null

  if (authLoading || tenantLoading) {
    return (
      <div style={{ padding: 24, color: "#9ca3af" }}>
        Loading workspace…
      </div>
    )
  }

  if (!identity) {
    return <div style={{ padding: 24 }}>Sign in to open the tenant workspace.</div>
  }

  if (tenantError || !tenant) {
    return (
      <div style={{ padding: 24, color: "#fca5a5" }}>
        {tenantError ? "Failed to load tenant." : "Tenant not found or access is not available."}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 12, letterSpacing: 1.4, color: "#8b8b9d", textTransform: "uppercase" }}>Current tenant</div>
          <h1 style={{ margin: "8px 0 0", fontSize: 32 }}>{tenant.name}</h1>
          <div style={{ fontSize: 13, color: "#6b7280", marginTop: 4 }}>{tenant.slug}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ padding: "8px 10px", background: "#1f2937", borderRadius: 999, fontSize: 12, color: "#e2e8f0" }}>
            {role}
          </span>
          <span style={{ padding: "6px 10px", borderRadius: 999, fontSize: 12, background: tenant.status === "active" ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.15)", color: tenant.status === "active" ? "#10b981" : "#ef4444" }}>
            {tenant.status}
          </span>
          <button
            type="button"
            onClick={() => router.push("/dashboard/tenant")}
            style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #3f3f4c", background: "transparent", color: "white", cursor: "pointer" }}
          >
            Switch tenant
          </button>
        </div>
      </div>

      {/* Nav */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
        {sections.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => router.push(`/dashboard/${item.key}`)}
            style={{ padding: "10px 14px", borderRadius: 10, background: item.key === activeSection ? "#8b5cf6" : "#111827", color: "white", border: "1px solid #2b2b38", cursor: "pointer" }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Overview section */}
      {activeSection === "overview" && overview && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 24 }}>
          {Object.entries(overview.agents ?? {}).map(([status, count]) => (
            <div key={status} style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
              <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Agents · {status}</div>
              <div style={{ marginTop: 8, fontSize: 28, fontWeight: 700 }}>{count as number}</div>
            </div>
          ))}
          {Object.entries(overview.runsLast24h ?? {}).map(([status, count]) => (
            <div key={status} style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
              <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Runs 24h · {status}</div>
              <div style={{ marginTop: 8, fontSize: 28, fontWeight: 700 }}>{count as number}</div>
            </div>
          ))}
          {Object.entries(overview.connectors ?? {}).map(([status, count]) => (
            <div key={status} style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
              <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Connectors · {status}</div>
              <div style={{ marginTop: 8, fontSize: 28, fontWeight: 700 }}>{count as number}</div>
            </div>
          ))}
        </div>
      )}

      {/* Identity cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <div style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
          <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Tenant ID</div>
          <div style={{ marginTop: 8, fontSize: 14, fontWeight: 700, wordBreak: "break-all", fontFamily: "monospace" }}>{tenant.id}</div>
        </div>
        <div style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
          <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Industry</div>
          <div style={{ marginTop: 8, fontSize: 18, fontWeight: 700 }}>{tenant.industry ?? "—"}</div>
        </div>
        <div style={{ padding: 18, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
          <div style={{ fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Your role</div>
          <div style={{ marginTop: 8, fontSize: 18, fontWeight: 700 }}>{role}</div>
        </div>
      </div>

      <div style={{ marginTop: 24, padding: 22, borderRadius: 14, background: "#111827", border: "1px solid #2b2b38" }}>
        <div style={{ marginBottom: 10, fontSize: 12, color: "#8b8b9d", textTransform: "uppercase" }}>Workspace scope</div>
        <div style={{ fontSize: 18 }}>
          {role === "READ_ONLY" ? "Read-only access for this tenant." : `Managing ${tenant.name} as ${role?.toLowerCase()}.`}
        </div>
      </div>
    </div>
  )
}
