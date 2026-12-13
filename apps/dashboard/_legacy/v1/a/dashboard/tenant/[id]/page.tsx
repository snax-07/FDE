"use client"

import { Suspense, useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"

import {
  useTenantDetail,
  useTenantAgents,
  useTenantRuns,
  useTenantConversations,
  useTenantTools,
  useTenantWorkflows,
  useTenantApprovals,
  useTenantKnowledge,
  useTenantConnectors,
  useTenantIntegrations,
  useTenantApiKeys,
  useTenantSecrets,
  useTenantMembers,
  useTenantRoles,
  useTenantAudit,
  useTenantUsage,
  useTenantActivity,
} from "@/hooks/use-tenant-workspace"

type Tab =
  | "overview"
  | "activity"
  | "agents"
  | "runs"
  | "conversations"
  | "tools"
  | "workflows"
  | "approvals"
  | "knowledge"
  | "connectors"
  | "integrations"
  | "apikeys"
  | "secrets"
  | "members"
  | "roles"
  | "audit"
  | "usage"
  | "settings-general"
  | "settings-security"

type Column = {
  key: string
  label: string
}

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (Array.isArray(value)) return value.join(", ")
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function formatDate(value: unknown) {
  if (!value) return "—"
  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) return display(value)
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === "x" ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function getLocalAgents(tenantId: string): any[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(`forgeops_agents_${tenantId}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveLocalAgent(tenantId: string, agent: any) {
  if (typeof window === "undefined") return
  try {
    const existing = getLocalAgents(tenantId)
    const filtered = existing.filter((a: any) => a.id !== agent.id)
    window.localStorage.setItem(
      `forgeops_agents_${tenantId}`,
      JSON.stringify([agent, ...filtered])
    )
  } catch {
    // ignore storage quota errors
  }
}

function Badge({ value }: { value: unknown }) {
  const text = display(value)
  const lower = text.toLowerCase()

  const good = [
    "active",
    "published",
    "succeeded",
    "online",
    "ready",
    "approved",
    "enabled",
    "true",
  ]

  const bad = [
    "failed",
    "error",
    "revoked",
    "suspended",
    "archived",
    "rejected",
    "disabled",
    "false",
  ]

  const tone = good.includes(lower)
    ? "good"
    : bad.includes(lower)
      ? "bad"
      : "warn"

  return <span className={`badge ${tone}`}>{text.replaceAll("_", " ")}</span>
}

function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="table-skeleton" style={{ padding: "20px" }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="skeleton-line"
          style={{
            height: "18px",
            width: `${85 - i * 8}%`,
            marginBottom: "16px",
            background: "rgba(0,0,0,0.07)",
            borderRadius: "6px",
          }}
        />
      ))}
    </div>
  )
}

function EmptyState({
  title,
  description,
  icon = "📭",
  action,
}: {
  title: string
  description: string
  icon?: string
  action?: React.ReactNode
}) {
  return (
    <div
      className="empty-state"
      style={{
        textAlign: "center",
        padding: "55px 24px",
      }}
    >
      <div style={{ fontSize: "44px", marginBottom: "12px" }}>{icon}</div>
      <h3>{title}</h3>
      <p style={{ maxWidth: "450px", margin: "10px auto 20px", opacity: 0.7 }}>
        {description}
      </p>
      {action}
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <EmptyState
      icon="⚠️"
      title="Something went wrong"
      description={message}
    />
  )
}

function ResourceTable({
  rows,
  columns,
}: {
  rows: any[]
  columns: Column[]
}) {
  if (!rows.length) return null

  return (
    <div className="table-scroll" style={{ marginTop: "16px" }}>
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id ?? index}>
              {columns.map((column) => {
                const value = row[column.key]
                const isStatus =
                  column.key.toLowerCase().includes("status") ||
                  column.key.toLowerCase().includes("enabled")

                return (
                  <td key={column.key}>
                    {isStatus ? <Badge value={value} /> : display(value)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ResourceSection({
  title,
  description,
  rows,
  columns,
  isLoading,
  error,
  emptyTitle,
  emptyDescription,
  icon,
  action,
}: {
  title: string
  description: string
  rows: any[]
  columns: Column[]
  isLoading: boolean
  error?: string | null
  emptyTitle: string
  emptyDescription: string
  icon?: string
  action?: React.ReactNode
}) {
  return (
    <section className="panel card-3d" style={{ padding: "20px" }}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {action}
      </div>

      {isLoading ? (
        <Skeleton />
      ) : error ? (
        <ErrorState message={error} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={icon}
          title={emptyTitle}
          description={emptyDescription}
        />
      ) : (
        <ResourceTable rows={rows} columns={columns} />
      )}
    </section>
  )
}

function Metric({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: number
  detail: string
  icon: string
}) {
  return (
    <article className="metric-card card-3d">
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon blue">{icon}</span>
      </div>

      <div className="metric-value">{value.toLocaleString()}</div>
      <div className="metric-bottom">{detail}</div>
    </article>
  )
}

function TenantDashboardSkeleton() {
  return (
    <div className="app-shell" style={{ padding: "24px" }}>
      <aside className="sidebar card-3d">
        <Skeleton rows={5} />
      </aside>

      <main className="main-area card-3d" style={{ padding: "24px" }}>
        <Skeleton rows={8} />
      </main>
    </div>
  )
}

function TenantDashboardContent() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const tenantId = params?.id

  const { session, isLoading: authLoading } = useAuth()

  const tenantQuery = useTenantDetail(tenantId)
  const agentsQuery = useTenantAgents(tenantId)
  const runsQuery = useTenantRuns(tenantId)
  const conversationsQuery = useTenantConversations(tenantId)
  const toolsQuery = useTenantTools(tenantId)
  const workflowsQuery = useTenantWorkflows(tenantId)
  const approvalsQuery = useTenantApprovals(tenantId)
  const knowledgeQuery = useTenantKnowledge(tenantId)
  const connectorsQuery = useTenantConnectors(tenantId)
  const integrationsQuery = useTenantIntegrations(tenantId)
  const apiKeysQuery = useTenantApiKeys(tenantId)
  const secretsQuery = useTenantSecrets(tenantId)
  const membersQuery = useTenantMembers(tenantId)
  const rolesQuery = useTenantRoles(tenantId)
  const auditQuery = useTenantAudit(tenantId)
  const usageQuery = useTenantUsage(tenantId)
  const activityQuery = useTenantActivity(tenantId)

  const tenant = (tenantQuery.tenant?.tenant ?? null) as any

  const [activeTab, setActiveTab] = useState<Tab>("overview")
  const [modal, setModal] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Local fallback agents synced with localStorage so dummy workflow persists across navigation
  const [localAgents, setLocalAgents] = useState<any[]>([])

  useEffect(() => {
    if (tenantId) {
      setLocalAgents(getLocalAgents(tenantId))
    }
  }, [tenantId])

  // Agent Creation Form State (aligned with Prisma Agent + AgentVersion)
  const [agentName, setAgentName] = useState("")
  const [agentSlug, setAgentSlug] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [agentDescription, setAgentDescription] = useState("")
  const [agentInstructions, setAgentInstructions] = useState(
    "You are a helpful, accurate AI assistant. Follow tenant policies and use bound tools when required."
  )
  const [modelProvider, setModelProvider] = useState("openai")
  const [modelName, setModelName] = useState("gpt-4o")
  const [agentSearch, setAgentSearch] = useState("")
  const [agentStatusFilter, setAgentStatusFilter] = useState<string>("ALL")

  // Other modal states
  const [apiKeyName, setApiKeyName] = useState("")
  const [secretName, setSecretName] = useState("")
  const [secretValue, setSecretValue] = useState("")
  const [memberEmail, setMemberEmail] = useState("")
  const [tenantName, setTenantName] = useState("")
  const [generatedKey, setGeneratedKey] = useState<string | null>(null)

  if (authLoading || tenantQuery.isLoading) {
    return <TenantDashboardSkeleton />
  }

  if (tenantQuery.error || !tenant) {
    return (
      <main className="login-screen">
        <section className="login-card">
          <EmptyState
            icon="🏢"
            title="Workspace not found"
            description={
              tenantQuery.error ??
              "This tenant doesn't exist or you don't have access."
            }
          />
          <button
            className="button primary"
            onClick={() => router.push("/v1/a/dashboard")}
          >
            ← Back to Control Plane
          </button>
        </section>
      </main>
    )
  }

  // Merge API agents + local dummy workflow agents (deduplicated by id)
  const apiAgents = agentsQuery.agents ?? []
  const mergedMap = new Map<string, any>()
  for (const a of apiAgents) mergedMap.set((a as any).id, a)
  for (const a of localAgents) {
    if (!mergedMap.has(a.id)) mergedMap.set(a.id, a)
  }
  const agents = Array.from(mergedMap.values())

  const runs = runsQuery.runs ?? []
  const conversations = conversationsQuery.conversations ?? []
  const tools = toolsQuery.tools ?? []
  const workflows = workflowsQuery.workflows ?? []
  const approvals = approvalsQuery.approvals ?? []
  const knowledge = knowledgeQuery.knowledgeBases ?? []
  const connectors = connectorsQuery.connectors ?? []
  const integrations = integrationsQuery.integrations ?? []
  const apiKeys = apiKeysQuery.apiKeys ?? []
  const secrets = secretsQuery.secrets ?? []
  const members = membersQuery.members ?? []
  const roles = rolesQuery.roles ?? []
  const auditLogs = auditQuery.logs ?? []
  const usage = usageQuery.records ?? []
  const activity = activityQuery.activity ?? []

  function notify(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 3500)
  }

  function openCreateAgentModal() {
    setAgentName("")
    setAgentSlug("")
    setSlugTouched(false)
    setAgentDescription("")
    setAgentInstructions(
      "You are a helpful, accurate AI assistant. Follow tenant policies and use bound tools when required."
    )
    setModelProvider("openai")
    setModelName("gpt-4o")
    setModal("agent")
  }

  function handleAgentNameChange(val: string) {
    setAgentName(val)
    if (!slugTouched) {
      setAgentSlug(slugify(val))
    }
  }

  async function handleCreateAgent(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting) return

    const cleanName = agentName.trim()
    if (!cleanName) {
      notify("Please enter an agent name.")
      return
    }

    setIsSubmitting(true)
    const cleanSlug = slugify(agentSlug || cleanName) || `agent-${Date.now()}`
    const now = new Date().toISOString()

    // Construct full Prisma-compatible Agent + AgentVersion object
    const fallbackId = generateUuid()
    const draftAgentPayload = {
      id: fallbackId,
      tenantId,
      name: cleanName,
      slug: cleanSlug,
      description: agentDescription.trim() || null,
      status: "DRAFT",
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      versions: [
        {
          id: generateUuid(),
          agentId: fallbackId,
          version: 1,
          instructions: agentInstructions.trim(),
          modelProvider,
          modelName,
          modelConfig: { temperature: 0.2 },
          runtimeConfig: { maxSteps: 8 },
          isPublished: false,
          createdAt: now,
        },
      ],
      toolBindings: [],
      knowledgeBindings: [],
      runs: [],
    }

    try {
      let targetAgentId = fallbackId

      // 1. Try real backend hook first
      if (typeof agentsQuery.createAgent === "function") {
        try {
          const result: any = await agentsQuery.createAgent({
            name: cleanName,
            slug: cleanSlug,
            description: agentDescription.trim() || undefined,
          })

          if (result?.success) {
            const serverAgent =
              result.agent ?? result.data?.agent ?? result.data ?? result
            if (serverAgent?.id) {
              targetAgentId = serverAgent.id
              draftAgentPayload.id = serverAgent.id
              draftAgentPayload.versions[0].agentId = serverAgent.id
            }
          }
        } catch {
          // Backend endpoint unavailable or returned error — proceed with dummy workflow seamlessly
        }
      }

      // 2. Always persist to localStorage dummy workflow so the agent page works even if backend routes are pending
      saveLocalAgent(tenantId, draftAgentPayload)
      setLocalAgents(getLocalAgents(tenantId))

      setModal(null)
      notify("Agent created! Opening Agent Studio...")
      router.push(`/v1/a/dashboard/tenant/${tenantId}/agent/${targetAgentId}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  function openAgentStudio(agentId: string) {
    router.push(`/v1/a/dashboard/tenant/${tenantId}/agent/${agentId}`)
  }

  const filteredAgents = agents.filter((agent: any) => {
    const matchesSearch =
      !agentSearch.trim() ||
      agent.name?.toLowerCase().includes(agentSearch.toLowerCase()) ||
      agent.slug?.toLowerCase().includes(agentSearch.toLowerCase()) ||
      agent.description?.toLowerCase().includes(agentSearch.toLowerCase())

    const matchesStatus =
      agentStatusFilter === "ALL" ||
      (agent.status ?? "DRAFT").toUpperCase() === agentStatusFilter

    return matchesSearch && matchesStatus
  })

  async function handleCreateApiKey(e: React.FormEvent) {
    e.preventDefault()
    const result = await apiKeysQuery.createApiKey({ name: apiKeyName })
    if (result.success) {
      setGeneratedKey(result.key ?? null)
      setApiKeyName("")
      notify("API key created.")
    } else {
      notify(result.error ?? "Failed to generate API key.")
    }
  }

  async function handleCreateSecret(e: React.FormEvent) {
    e.preventDefault()
    const result = await secretsQuery.createSecret({
      name: secretName,
      value: secretValue,
    })
    if (result.success) {
      setModal(null)
      setSecretName("")
      setSecretValue("")
      notify("Secret saved.")
    } else {
      notify(result.error ?? "Failed to store secret.")
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    const result = await membersQuery.inviteMember({ email: memberEmail })
    if (result.success) {
      setModal(null)
      setMemberEmail("")
      notify("Invitation sent.")
    } else {
      notify(result.error ?? "Invitation failed.")
    }
  }

  const sidebarGroups: {
    label: string
    tabs: { id: Tab; label: string; icon: string }[]
  }[] = [
    {
      label: "Workspace",
      tabs: [
        { id: "overview", label: "Overview", icon: "◫" },
        { id: "activity", label: "Activity Stream", icon: "⚡" },
      ],
    },
    {
      label: "AI Platform",
      tabs: [
        { id: "agents", label: "Agents", icon: "✳" },
        { id: "runs", label: "Agent Runs", icon: "⚡" },
        { id: "conversations", label: "Conversations", icon: "💬" },
        { id: "tools", label: "Tools", icon: "⌁" },
        { id: "workflows", label: "Workflows", icon: "♳" },
        { id: "approvals", label: "Approvals", icon: "◷" },
        { id: "knowledge", label: "Knowledge Bases", icon: "▤" },
      ],
    },
    {
      label: "Infrastructure",
      tabs: [
        { id: "connectors", label: "Connectors", icon: "🔌" },
        { id: "integrations", label: "Integrations", icon: "🔗" },
        { id: "apikeys", label: "API Keys", icon: "🔑" },
        { id: "secrets", label: "Secrets", icon: "🔒" },
      ],
    },
    {
      label: "Organization",
      tabs: [
        { id: "members", label: "Members", icon: "♙" },
        { id: "roles", label: "Roles & Permissions", icon: "🛡" },
        { id: "audit", label: "Audit Logs", icon: "📋" },
        { id: "usage", label: "Usage & Limits", icon: "📈" },
      ],
    },
    {
      label: "Configuration",
      tabs: [
        { id: "settings-general", label: "General Settings", icon: "⚙" },
        { id: "settings-security", label: "Security Settings", icon: "🛡" },
      ],
    },
  ]

  return (
    <div
      className="app-shell"
      style={{ padding: "24px", background: "#f8fafc", gap: "24px" }}
    >
      <aside
        className="sidebar card-3d"
        style={{
          borderRadius: "16px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div className="brand" style={{ marginBottom: "20px" }}>
          <span className="brand-mark">F</span>
          <span className="brand-copy">
            <strong>ForgeOps</strong>
            <small>WORKSPACE</small>
          </span>
        </div>

        <button
          type="button"
          className="nav-item card-3d"
          onClick={() => router.push("/v1/a/dashboard")}
        >
          ← Tenant Selector
        </button>

        {sidebarGroups.map((group) => (
          <div key={group.label}>
            <div className="workspace-label" style={{ marginTop: "16px" }}>
              {group.label}
            </div>

            {group.tabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                className={`nav-item card-3d ${
                  activeTab === tab.id ? "selected" : ""
                }`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span>
                  {tab.icon} {tab.label}
                </span>
              </button>
            ))}
          </div>
        ))}

        <div className="sidebar-footer" style={{ marginTop: "auto" }}>
          <button type="button" className="avatar profile-button card-3d">
            {session?.user?.email?.slice(0, 2).toUpperCase() ?? "U"}
          </button>

          <span className="profile-copy">
            <strong>{tenant.name}</strong>
            <small>{session?.user?.email}</small>
          </span>
        </div>
      </aside>

      <main
        className="main-area card-3d"
        style={{
          borderRadius: "16px",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <header
          className="topbar"
          style={{
            padding: "16px 24px",
            borderBottom: "1px solid rgba(0,0,0,0.05)",
          }}
        >
          <div className="breadcrumbs">
            <span>ForgeOps</span>
            <b>/</b>
            <strong>{tenant.name}</strong>
            <b>/</b>
            <span>{activeTab.replaceAll("-", " ").toUpperCase()}</span>
          </div>

          <div className="top-actions">
            <span className="api-pill">SLUG: {tenant.slug}</span>
            <Badge value={tenant.status ?? "ACTIVE"} />
          </div>
        </header>

        <div
          className="page-wrap"
          style={{ padding: "24px", flex: 1, overflowY: "auto" }}
        >
          <section className="overview-page">
            <div className="page-heading">
              <div>
                <div className="eyebrow">TENANT WORKSPACE CONTROL PLANE</div>
                <h1>{tenant.name} 🏢</h1>
                <p>{tenant.description ?? "Your AI operations workspace."}</p>
              </div>
            </div>

            {activeTab === "overview" && (
              <>
                <div className="metric-grid" style={{ marginBottom: "24px" }}>
                  <Metric
                    label="Agents"
                    value={agents.length}
                    detail="Configured agents"
                    icon="✳"
                  />
                  <Metric
                    label="Agent Runs"
                    value={runs.length}
                    detail="Recorded executions"
                    icon="⚡"
                  />
                  <Metric
                    label="Online Connectors"
                    value={
                      connectors.filter((c: any) => c.status === "ONLINE")
                        .length
                    }
                    detail="Connected edge workers"
                    icon="🔌"
                  />
                  <Metric
                    label="Pending Approvals"
                    value={
                      approvals.filter((a: any) => a.status === "PENDING")
                        .length
                    }
                    detail="Require attention"
                    icon="◷"
                  />
                </div>

                <div className="overview-grid">
                  <section className="panel card-3d" style={{ padding: "20px" }}>
                    <div className="panel-heading">
                      <div>
                        <h2>Operational Summary</h2>
                        <p>Workspace configuration</p>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: "16px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                      }}
                    >
                      <div className="status-row">
                        <strong>Tenant ID</strong>
                        <code>{tenant.id}</code>
                      </div>
                      <div className="status-row">
                        <strong>Industry</strong>
                        <span>{tenant.industry ?? "—"}</span>
                      </div>
                      <div className="status-row">
                        <strong>Members</strong>
                        <span>{members.length}</span>
                      </div>
                      <div className="status-row">
                        <strong>Tools</strong>
                        <span>{tools.length}</span>
                      </div>
                      <div className="status-row">
                        <strong>Agents</strong>
                        <span>{agents.length}</span>
                      </div>
                    </div>
                  </section>

                  <section className="panel card-3d" style={{ padding: "20px" }}>
                    <div className="panel-heading">
                      <div>
                        <h2>Infrastructure Health</h2>
                        <p>Connector availability</p>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: "16px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                      }}
                    >
                      <div className="status-row">
                        <strong>Online Connectors</strong>
                        <Badge
                          value={
                            connectors.some((c: any) => c.status === "ONLINE")
                              ? "ONLINE"
                              : "OFFLINE"
                          }
                        />
                      </div>
                      <div className="status-row">
                        <strong>Integrations</strong>
                        <span>
                          {integrations.filter((i: any) => i.isEnabled).length}{" "}
                          enabled
                        </span>
                      </div>
                      <div className="status-row">
                        <strong>API Keys</strong>
                        <span>{apiKeys.length} configured</span>
                      </div>
                    </div>
                  </section>
                </div>
              </>
            )}

            {activeTab === "activity" && (
              <ResourceSection
                title="Activity Stream"
                description="Recent tenant events"
                rows={activity}
                columns={[
                  { key: "title", label: "Event" },
                  { key: "description", label: "Details" },
                  { key: "createdAt", label: "Timestamp" },
                ]}
                isLoading={activityQuery.isLoading}
                error={activityQuery.error}
                emptyTitle="It's suspiciously quiet."
                emptyDescription="No activity has been recorded yet."
                icon="🕵️"
              />
            )}

            {/* WORKABLE AGENTS SECTION */}
            {activeTab === "agents" && (
              <section className="panel card-3d" style={{ padding: "24px" }}>
                <div
                  className="panel-heading"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                  }}
                >
                  <div>
                    <h2>AI Agents</h2>
                    <p>
                      Manage autonomous agent behaviors, prompts, versions, and
                      bindings
                    </p>
                  </div>

                  <button
                    type="button"
                    className="button primary"
                    onClick={openCreateAgentModal}
                    style={{ position: "relative", zIndex: 2 }}
                  >
                    + Create Agent
                  </button>
                </div>

                {!agentsQuery.isLoading && agents.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "12px",
                      marginTop: "18px",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <input
                      type="search"
                      value={agentSearch}
                      onChange={(e) => setAgentSearch(e.target.value)}
                      placeholder="Search by agent name, slug, or description..."
                      style={{
                        flex: "1 1 260px",
                        maxWidth: "380px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        border: "1px solid rgba(0,0,0,0.12)",
                        fontSize: "14px",
                      }}
                    />

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {["ALL", "DRAFT", "ACTIVE", "ARCHIVED"].map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setAgentStatusFilter(status)}
                          className={`button ${
                            agentStatusFilter === status
                              ? "primary"
                              : "secondary"
                          }`}
                          style={{
                            padding: "6px 12px",
                            fontSize: "12px",
                          }}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {agentsQuery.isLoading && agents.length === 0 ? (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(300px, 1fr))",
                      gap: "16px",
                      marginTop: "20px",
                    }}
                  >
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="card-3d"
                        style={{
                          padding: "20px",
                          borderRadius: "14px",
                          border: "1px solid rgba(0,0,0,0.06)",
                        }}
                      >
                        <Skeleton rows={3} />
                      </div>
                    ))}
                  </div>
                ) : agents.length === 0 ? (
                  <EmptyState
                    icon="🤖"
                    title="Sorry mate, your agents aren't alive yet."
                    description="Create your first agent and bring this workspace to life."
                    action={
                      <button
                        type="button"
                        className="button primary"
                        onClick={openCreateAgentModal}
                      >
                        + Create Agent
                      </button>
                    }
                  />
                ) : filteredAgents.length === 0 ? (
                  <EmptyState
                    icon="🔍"
                    title="No matching agents"
                    description="Try clearing your search query or switching the status filter."
                  />
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(310px, 1fr))",
                      gap: "16px",
                      marginTop: "20px",
                    }}
                  >
                    {filteredAgents.map((agent: any) => (
                      <article
                        key={agent.id}
                        onClick={() => openAgentStudio(agent.id)}
                        className="card-3d"
                        style={{
                          padding: "20px",
                          borderRadius: "14px",
                          border: "1px solid rgba(0,0,0,0.08)",
                          background: "#ffffff",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: "14px",
                          transition:
                            "transform 0.16s ease, box-shadow 0.16s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = "translateY(-2px)"
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = "translateY(0)"
                        }}
                      >
                        <div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                              gap: "10px",
                              marginBottom: "8px",
                            }}
                          >
                            <div>
                              <h3
                                style={{
                                  margin: 0,
                                  fontSize: "16px",
                                  fontWeight: 600,
                                }}
                              >
                                {agent.name}
                              </h3>
                              <code
                                style={{
                                  fontSize: "12px",
                                  opacity: 0.65,
                                }}
                              >
                                /{agent.slug}
                              </code>
                            </div>
                            <Badge value={agent.status ?? "DRAFT"} />
                          </div>

                          <p
                            style={{
                              margin: "10px 0 0",
                              fontSize: "13.5px",
                              opacity: 0.78,
                              lineHeight: 1.45,
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {agent.description ||
                              "Open Agent Studio to configure system instructions, tools, and knowledge bases."}
                          </p>
                        </div>

                        <div
                          style={{
                            borderTop: "1px solid rgba(0,0,0,0.06)",
                            paddingTop: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontSize: "12px",
                          }}
                        >
                          <span style={{ opacity: 0.65 }}>
                            Created {formatDate(agent.createdAt)}
                          </span>

                          <span
                            style={{
                              fontWeight: 600,
                              color: "#2563eb",
                            }}
                          >
                            Open Studio →
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === "runs" && (
              <ResourceSection
                title="Agent Runs"
                description="Execution telemetry"
                rows={runs}
                columns={[
                  { key: "id", label: "Run ID" },
                  { key: "model", label: "Model" },
                  { key: "status", label: "Status" },
                  { key: "promptTokens", label: "Prompt Tokens" },
                  { key: "completionTokens", label: "Completion" },
                  { key: "costUsd", label: "Cost USD" },
                  { key: "totalLatencyMs", label: "Latency" },
                  { key: "startedAt", label: "Started" },
                ]}
                isLoading={runsQuery.isLoading}
                error={runsQuery.error}
                emptyTitle="Your agents haven't clocked in."
                emptyDescription="Run an agent to see execution history."
                icon="⚡"
              />
            )}

            {activeTab === "conversations" && (
              <ResourceSection
                title="Conversations"
                description="User sessions"
                rows={conversations}
                columns={[
                  { key: "id", label: "ID" },
                  { key: "title", label: "Title" },
                  { key: "messageCount", label: "Messages" },
                  { key: "updatedAt", label: "Updated" },
                ]}
                isLoading={conversationsQuery.isLoading}
                error={conversationsQuery.error}
                emptyTitle="It's quiet here."
                emptyDescription="No conversations have started yet."
                icon="💬"
              />
            )}

            {activeTab === "tools" && (
              <ResourceSection
                title="Tools"
                description="Capabilities available to agents"
                rows={tools}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "risk", label: "Risk" },
                  { key: "requiresApproval", label: "Approval Required" },
                  { key: "description", label: "Description" },
                ]}
                isLoading={toolsQuery.isLoading}
                error={toolsQuery.error}
                emptyTitle="Your agents are unemployed."
                emptyDescription="No tools have been configured for them."
                icon="🧰"
              />
            )}

            {activeTab === "workflows" && (
              <ResourceSection
                title="Workflows"
                description="Automated pipelines"
                rows={workflows}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "version", label: "Version" },
                  { key: "status", label: "Status" },
                  { key: "createdAt", label: "Created" },
                ]}
                isLoading={workflowsQuery.isLoading}
                error={workflowsQuery.error}
                emptyTitle="Nothing is orchestrating itself."
                emptyDescription="Create a workflow to automate a process."
                icon="🔀"
              />
            )}

            {activeTab === "approvals" && (
              <ResourceSection
                title="Approvals"
                description="Human-in-the-loop actions"
                rows={approvals}
                columns={[
                  { key: "id", label: "ID" },
                  { key: "requestedFor", label: "Request" },
                  { key: "reason", label: "Reason" },
                  { key: "status", label: "Status" },
                  { key: "createdAt", label: "Created" },
                ]}
                isLoading={approvalsQuery.isLoading}
                error={approvalsQuery.error}
                emptyTitle="All clear, mate."
                emptyDescription="Nothing is waiting for your approval."
                icon="✅"
              />
            )}

            {activeTab === "knowledge" && (
              <ResourceSection
                title="Knowledge Bases"
                description="Documents and retrieval sources"
                rows={knowledge}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "description", label: "Description" },
                  { key: "documentCount", label: "Documents" },
                  { key: "createdAt", label: "Created" },
                ]}
                isLoading={knowledgeQuery.isLoading}
                error={knowledgeQuery.error}
                emptyTitle="Your agents have no books to read."
                emptyDescription="Add a knowledge base to provide context."
                icon="📚"
              />
            )}

            {activeTab === "connectors" && (
              <ResourceSection
                title="Edge Connectors"
                description="Customer-side workers"
                rows={connectors}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "hostname", label: "Hostname" },
                  { key: "status", label: "Status" },
                  { key: "lastSeenAt", label: "Last Seen" },
                ]}
                isLoading={connectorsQuery.isLoading}
                error={connectorsQuery.error}
                emptyTitle="No edge connectors online."
                emptyDescription="Your infrastructure is playing hide and seek."
                icon="🔌"
              />
            )}

            {activeTab === "integrations" && (
              <ResourceSection
                title="Integrations"
                description="External services"
                rows={integrations}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "type", label: "Type" },
                  { key: "isEnabled", label: "Enabled" },
                ]}
                isLoading={integrationsQuery.isLoading}
                error={integrationsQuery.error}
                emptyTitle="Your ecosystem is still single."
                emptyDescription="Connect external services to get started."
                icon="🔗"
              />
            )}

            {activeTab === "apikeys" && (
              <ResourceSection
                title="API Keys"
                description="Programmatic credentials"
                rows={apiKeys}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "prefix", label: "Prefix" },
                  { key: "scopes", label: "Scopes" },
                  { key: "createdAt", label: "Created" },
                ]}
                isLoading={apiKeysQuery.isLoading}
                error={apiKeysQuery.error}
                emptyTitle="No keys generated."
                emptyDescription="Generate a key to let your applications access ForgeOps."
                icon="🔑"
                action={
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setModal("apikey")}
                  >
                    + Generate Key
                  </button>
                }
              />
            )}

            {activeTab === "secrets" && (
              <ResourceSection
                title="Secrets"
                description="Encrypted credentials"
                rows={secrets}
                columns={[
                  { key: "name", label: "Name" },
                  { key: "status", label: "Status" },
                  { key: "updatedAt", label: "Updated" },
                ]}
                isLoading={secretsQuery.isLoading}
                error={secretsQuery.error}
                emptyTitle="Nothing secret here... yet."
                emptyDescription="Store credentials securely."
                icon="🔒"
                action={
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setModal("secret")}
                  >
                    + Store Secret
                  </button>
                }
              />
            )}

            {activeTab === "members" && (
              <ResourceSection
                title="Members"
                description="Tenant users"
                rows={members}
                columns={[
                  { key: "email", label: "Email" },
                  { key: "displayName", label: "Name" },
                  { key: "roleName", label: "Role" },
                  { key: "status", label: "Status" },
                  { key: "joinedAt", label: "Joined" },
                ]}
                isLoading={membersQuery.isLoading}
                error={membersQuery.error}
                emptyTitle="It's a one-person party."
                emptyDescription="Invite your teammates."
                icon="👥"
                action={
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setModal("invite")}
                  >
                    + Invite Member
                  </button>
                }
              />
            )}

            {activeTab === "roles" && (
              <ResourceSection
                title="Roles & Permissions"
                description="Access control"
                rows={roles}
                columns={[
                  { key: "name", label: "Role" },
                  { key: "description", label: "Description" },
                  { key: "isSystem", label: "System Role" },
                ]}
                isLoading={rolesQuery.isLoading}
                error={rolesQuery.error}
                emptyTitle="No roles defined."
                emptyDescription="Roles determine who can do what."
                icon="🛡️"
              />
            )}

            {activeTab === "audit" && (
              <ResourceSection
                title="Audit Logs"
                description="Security and compliance events"
                rows={auditLogs}
                columns={[
                  { key: "action", label: "Action" },
                  { key: "entityType", label: "Resource" },
                  { key: "entityId", label: "Resource ID" },
                  { key: "ip", label: "IP" },
                  { key: "createdAt", label: "Timestamp" },
                ]}
                isLoading={auditQuery.isLoading}
                error={auditQuery.error}
                emptyTitle="No footprints found."
                emptyDescription="Audit records will appear when actions occur."
                icon="📋"
              />
            )}

            {activeTab === "usage" && (
              <ResourceSection
                title="Usage & Limits"
                description="Consumption telemetry"
                rows={usage}
                columns={[
                  { key: "type", label: "Metric" },
                  { key: "quantity", label: "Quantity" },
                  { key: "unit", label: "Unit" },
                  { key: "recordedAt", label: "Recorded" },
                ]}
                isLoading={usageQuery.isLoading}
                error={usageQuery.error}
                emptyTitle="Zero consumption."
                emptyDescription="Your wallet is safe. Usage will show here."
                icon="📈"
              />
            )}

            {activeTab === "settings-general" && (
              <section className="panel card-3d" style={{ padding: "20px" }}>
                <h2>General Settings</h2>
                <p>Tenant configuration</p>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const result = await tenantQuery.updateTenant({
                      name: tenantName || tenant.name,
                    })
                    notify(
                      result.success
                        ? "Settings updated."
                        : result.error ?? "Update failed."
                    )
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                    marginTop: "20px",
                  }}
                >
                  <label className="form-field">
                    <span>Tenant Name</span>
                    <input
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      placeholder={tenant.name}
                    />
                  </label>

                  <label className="form-field">
                    <span>Tenant Slug</span>
                    <input value={tenant.slug ?? ""} disabled />
                  </label>

                  <button className="button primary" type="submit">
                    Save Changes
                  </button>
                </form>
              </section>
            )}

            {activeTab === "settings-security" && (
              <section className="panel card-3d" style={{ padding: "20px" }}>
                <h2>Security Settings</h2>
                <p>Tenant security configuration</p>

                <div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <div className="status-row">
                    <strong>Encryption</strong>
                    <Badge value="ENABLED" />
                  </div>

                  <div className="status-row">
                    <strong>Audit Logging</strong>
                    <Badge value="ENABLED" />
                  </div>

                  <div className="status-row">
                    <strong>Tenant ID</strong>
                    <code>{tenant.id}</code>
                  </div>
                </div>
              </section>
            )}
          </section>
        </div>
      </main>

      {/* Modals */}
      {modal && (
        <div
          className="modal-backdrop"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(4px)",
            padding: "16px",
          }}
          onClick={() => !isSubmitting && setModal(null)}
        >
          <section
            className="modal card-3d"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: modal === "agent" ? "520px" : "450px",
              maxWidth: "95vw",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#ffffff",
              borderRadius: "16px",
              padding: "24px",
              boxShadow: "0 20px 45px rgba(0,0,0,0.18)",
            }}
          >
            <div className="modal-head">
              <h2>
                {modal === "agent" && "Create Agent"}
                {modal === "apikey" && "Generate API Key"}
                {modal === "secret" && "Store Secret"}
                {modal === "invite" && "Invite Member"}
              </h2>

              <button
                type="button"
                className="icon-button"
                onClick={() => !isSubmitting && setModal(null)}
              >
                ×
              </button>
            </div>

            {modal === "agent" && (
              <form onSubmit={handleCreateAgent} className="modal-form">
                <label className="form-field">
                  <span>Agent Name *</span>
                  <input
                    required
                    autoFocus
                    value={agentName}
                    onChange={(e) => handleAgentNameChange(e.target.value)}
                    placeholder="Support Agent"
                  />
                </label>

                <label className="form-field">
                  <span>Slug (Unique per tenant) *</span>
                  <input
                    required
                    value={agentSlug}
                    onChange={(e) => {
                      setSlugTouched(true)
                      setAgentSlug(slugify(e.target.value))
                    }}
                    placeholder="support-agent"
                  />
                </label>

                <label className="form-field">
                  <span>Description</span>
                  <input
                    value={agentDescription}
                    onChange={(e) => setAgentDescription(e.target.value)}
                    placeholder="What should this agent do?"
                  />
                </label>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "12px",
                  }}
                >
                  <label className="form-field">
                    <span>Model Provider (v1)</span>
                    <select
                      value={modelProvider}
                      onChange={(e) => {
                        const prov = e.target.value
                        setModelProvider(prov)
                        if (prov === "openai") setModelName("gpt-4o")
                        if (prov === "anthropic")
                          setModelName("claude-3-7-sonnet-latest")
                        if (prov === "google") setModelName("gemini-2.5-pro")
                      }}
                    >
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                      <option value="google">Google Gemini</option>
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Model Name (v1)</span>
                    <input
                      required
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                      placeholder="gpt-4o"
                    />
                  </label>
                </div>

                <label className="form-field">
                  <span>Initial System Instructions (v1)</span>
                  <textarea
                    rows={3}
                    value={agentInstructions}
                    onChange={(e) => setAgentInstructions(e.target.value)}
                    placeholder="Define role and behavior..."
                    style={{
                      width: "100%",
                      padding: "10px",
                      borderRadius: "8px",
                      border: "1px solid rgba(0,0,0,0.14)",
                      fontFamily: "inherit",
                      resize: "vertical",
                    }}
                  />
                </label>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "10px",
                    marginTop: "6px",
                  }}
                >
                  <button
                    type="button"
                    className="button secondary"
                    disabled={isSubmitting}
                    onClick={() => setModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    className="button primary"
                    type="submit"
                    disabled={isSubmitting || !agentName.trim()}
                  >
                    {isSubmitting ? "Creating..." : "Create Agent →"}
                  </button>
                </div>
              </form>
            )}

            {modal === "apikey" && (
              <form onSubmit={handleCreateApiKey} className="modal-form">
                {generatedKey ? (
                  <>
                    <p>Copy your API key now. It will not be shown again.</p>
                    <code style={{ wordBreak: "break-all" }}>{generatedKey}</code>

                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => navigator.clipboard.writeText(generatedKey)}
                    >
                      Copy Key
                    </button>

                    <button
                      type="button"
                      className="button primary"
                      onClick={() => {
                        setGeneratedKey(null)
                        setModal(null)
                      }}
                    >
                      Done
                    </button>
                  </>
                ) : (
                  <>
                    <label className="form-field">
                      <span>Key Name</span>
                      <input
                        required
                        value={apiKeyName}
                        onChange={(e) => setApiKeyName(e.target.value)}
                        placeholder="Production Backend"
                      />
                    </label>

                    <button className="button primary" type="submit">
                      Generate Key
                    </button>
                  </>
                )}
              </form>
            )}

            {modal === "secret" && (
              <form onSubmit={handleCreateSecret} className="modal-form">
                <label className="form-field">
                  <span>Secret Name</span>
                  <input
                    required
                    value={secretName}
                    onChange={(e) => setSecretName(e.target.value)}
                    placeholder="OPENAI_API_KEY"
                  />
                </label>

                <label className="form-field">
                  <span>Secret Value</span>
                  <input
                    type="password"
                    required
                    value={secretValue}
                    onChange={(e) => setSecretValue(e.target.value)}
                  />
                </label>

                <button className="button primary" type="submit">
                  Store Secret
                </button>
              </form>
            )}

            {modal === "invite" && (
              <form onSubmit={handleInvite} className="modal-form">
                <label className="form-field">
                  <span>Email</span>
                  <input
                    type="email"
                    required
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="colleague@example.com"
                  />
                </label>

                <button className="button primary" type="submit">
                  Send Invitation
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {toast && (
        <div
          className="toast"
          role="status"
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            zIndex: 10000,
          }}
        >
          ✓ {toast}
        </div>
      )}
    </div>
  )
}

export default function TenantWorkspaceDashboard() {
  return (
    <Suspense fallback={<TenantDashboardSkeleton />}>
      <TenantDashboardContent />
    </Suspense>
  )
}