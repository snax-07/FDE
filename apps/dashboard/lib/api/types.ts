/**
 * Response shapes from the Cloud API. These mirror the serializers in
 * apps/cloud/src/modules/*; unknown fields are tolerated by design (see
 * docs/api/README.md §8), so every type here is a floor, not a ceiling.
 */

export type Iso = string

// ------------------------------------------------------------------ enums

export const AGENT_STATUSES = ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"] as const
export type AgentStatus = (typeof AGENT_STATUSES)[number]

export const RUN_STATUSES = ["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL", "SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"] as const
export type RunStatus = (typeof RUN_STATUSES)[number]
export const TERMINAL_RUN_STATUSES: ReadonlySet<string> = new Set(["SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"])

export const WORKFLOW_STATUSES = ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"] as const
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number]

export const EXECUTION_STATUSES = ["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL", "SUCCEEDED", "FAILED", "CANCELLED"] as const
export type ExecutionStatus = string

export const CONNECTOR_STATUSES = ["PENDING", "ONLINE", "OFFLINE", "REVOKED"] as const
export type ConnectorStatus = (typeof CONNECTOR_STATUSES)[number]

export const PROVIDER_TYPES = ["OPENAI", "ANTHROPIC", "AZURE_OPENAI", "OPENAI_COMPATIBLE", "OLLAMA"] as const
export type ProviderType = (typeof PROVIDER_TYPES)[number]

export const JOB_STATUSES = ["QUEUED", "RETRYING", "RUNNING", "SUCCEEDED", "FAILED", "DEAD", "CANCELLED"] as const
export type JobStatus = string

export type ExecutionTarget = "CLOUD" | "EDGE"
export type AuditOutcome = "SUCCESS" | "FAILURE" | "DENIED"
export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR"

// ------------------------------------------------------------------- auth

export type User = {
  id: string
  email: string
  displayName: string | null
  platformRole: string
  emailVerified: boolean
  createdAt: Iso
  lastLoginAt: Iso | null
}

export type TenantSummary = { id: string; name: string; slug: string; status: string }
export type RoleSummary = { key: string; name: string }

export type Membership = { tenant: TenantSummary; role: RoleSummary; joinedAt: Iso }

export type Me = {
  user: User
  canCreateTenants: boolean
  tenantCreationPolicy: "open" | "restricted"
  memberships: Membership[]
  session: { id: string; via: "cookie" | "bearer" }
}

export type LoginResult = { user: User; csrfToken: string; expiresAt: Iso }

export type SessionRecord = {
  id: string
  ip: string | null
  userAgent: string | null
  createdAt: Iso
  lastUsedAt: Iso | null
  expiresAt: Iso
  current?: boolean
}

export type LoginAttempt = {
  id: string
  success: boolean
  reason: string | null
  ip: string | null
  userAgent: string | null
  createdAt: Iso
}

// ----------------------------------------------------------------- tenant

export type Tenant = {
  id: string
  name: string
  slug: string
  description?: string | null
  industry?: string | null
  status: string
  createdAt?: Iso
  updatedAt?: Iso
  role?: RoleSummary
}

export type TenantOverview = {
  agents: Record<string, number>
  runsLast24h: Record<string, number>
  connectors: Record<string, number>
  members: number
  pendingInvitations: number
  pendingApprovals: number
  jobs: Record<string, number>
  recentRuns: Array<{
    id: string
    status: RunStatus
    createdAt: Iso
    finishedAt: Iso | null
    totalLatencyMs: number | null
    agent: { id: string; name: string } | null
  }>
}

export type SettingEntry = { value: number; default: number; description: string; overridden: boolean }
export type TenantSettings = Record<string, SettingEntry>

// ---------------------------------------------------------------- members

export type Member = {
  id: string
  status: string
  joinedAt: Iso
  user: { id: string; email: string; displayName: string | null; lastLoginAt?: Iso | null }
  role: { id: string; key: string; name: string }
}

export type Role = {
  id: string
  key: string
  name: string
  description: string | null
  isSystem: boolean
  permissions: string[]
  memberCount?: number
}

export type Invitation = {
  id: string
  email: string
  status: string
  expiresAt: Iso
  createdAt: Iso
  role: { id: string; name: string } | null
  invitedBy?: { email: string; displayName: string | null } | null
  tenant?: TenantSummary
}

// ----------------------------------------------------------------- agents

export type ExecutionPolicy = {
  maxConcurrentRuns: number
  timeoutMs: number
  maxInputChars: number
  maxOutputTokens: number
  maxRetries: number
}

export type AgentVersion = {
  version: number
  instructions: string
  modelName: string
  modelProvider?: string | null
  provider?: { id: string; name: string } | null
  temperature?: number | null
  isPublished?: boolean
  changeNote?: string | null
  createdAt: Iso
}

export type Agent = {
  id: string
  name: string
  slug: string
  description: string | null
  status: AgentStatus
  executionTarget: ExecutionTarget
  connector: { id: string; name: string; status?: ConnectorStatus } | null
  capabilities: string[]
  executionPolicy: ExecutionPolicy
  publishedVersion: number | null
  latestVersion: number | null
  lastRunAt: Iso | null
  createdAt: Iso
  updatedAt: Iso
  archivedAt: Iso | null
  published: AgentVersion | null
  stats?: Record<string, number>
  health?: string
}

// ------------------------------------------------------------------- runs

export type Run = {
  id: string
  status: RunStatus
  executionTarget: ExecutionTarget
  agent: { id: string; name?: string }
  agentVersion: number | null
  model: string
  modelProvider: string | null
  providerId: string | null
  connector: { id: string; name?: string } | null
  initiatedBy: { id: string; email?: string; displayName?: string | null }
  input: { prompt?: string; context?: Record<string, unknown> } | null
  output: { text?: string } & Record<string, unknown> | null
  error: string | null
  errorCode: string | null
  attempt: number
  promptTokens: number
  completionTokens: number
  costUsd: string | null
  llmLatencyMs: number | null
  totalLatencyMs: number | null
  workflowExecutionId: string | null
  workflowStepKey: string | null
  idempotencyKey: string | null
  cancelRequestedAt: Iso | null
  createdAt: Iso
  startedAt: Iso | null
  finishedAt: Iso | null
  updatedAt: Iso
}

export type RunLog = {
  id: string
  seq: number
  level: LogLevel
  source: string
  message: string
  data?: Record<string, unknown> | null
  createdAt: Iso
}

// -------------------------------------------------------------- workflows

export type WorkflowAgentStep = { key: string; type: "agent"; name?: string; agentId: string; prompt: string }
export type WorkflowApprovalStep = { key: string; type: "approval"; name?: string; title: string; description?: string; expiresInHours: number }
export type WorkflowStepDefinition = WorkflowAgentStep | WorkflowApprovalStep
export type WorkflowDefinition = { steps: WorkflowStepDefinition[] }

export type Workflow = {
  id: string
  name: string
  description: string | null
  status: WorkflowStatus
  version?: number
  /** Only the detail endpoint sends this; the list sends stepCount. */
  definition?: WorkflowDefinition
  createdBy?: { email: string; displayName: string | null } | null
  executionCount?: number
  createdAt: Iso
  updatedAt: Iso
}

export type WorkflowExecution = {
  id: string
  status: ExecutionStatus
  workflow: { id?: string; name: string }
  workflowVersion?: number
  triggeredBy?: { id: string; email?: string; displayName?: string | null } | null
  input: Record<string, unknown> | null
  output: Record<string, unknown> | null
  error: string | null
  startedAt: Iso | null
  finishedAt: Iso | null
  createdAt: Iso
  steps?: Array<{
    id: string
    stepKey: string
    stepType: string
    status: string
    position: number
    agentRunId: string | null
    error: string | null
    startedAt: Iso | null
    finishedAt: Iso | null
  }>
}

export type Approval = {
  id: string
  status: string
  title?: string
  reason: string | null
  requestedFor: string
  expiresAt?: Iso | null
  decidedAt?: Iso | null
  decidedBy?: { email: string; displayName: string | null } | null
  workflowExecutionId: string | null
  createdAt: Iso
}

// ------------------------------------------------------------- connectors

export type ConnectorHeartbeat = {
  id: string
  latencyMs: number | null
  cpuPercent: number | null
  memoryMb: number | null
  activeRuns: number | null
  status: string | null
  createdAt: Iso
}

export type Connector = {
  id: string
  name: string
  description: string | null
  status: ConnectorStatus
  version: string | null
  hostname: string | null
  os: string | null
  arch: string | null
  capabilities: string[]
  keyFingerprint: string | null
  registeredAt: Iso | null
  enrollmentExpiresAt: Iso | null
  enrollmentPending: boolean
  configVersion: number
  config: Record<string, unknown> | null
  lastSeenAt: Iso | null
  lastIp: string | null
  createdAt: Iso
  updatedAt: Iso
  revokedAt: Iso | null
  agentCount?: number
  heartbeats?: ConnectorHeartbeat[]
  agents?: Array<{ id: string; name: string; status: AgentStatus }>
  runCounts?: Record<string, number>
}

export type ConnectorCreated = {
  connector: Connector
  enrollmentToken: string
  enrollmentExpiresAt: Iso
}

// --------------------------------------------------------------- providers

export type Provider = {
  id: string
  name: string
  type: ProviderType
  baseUrl: string | null
  defaultModel: string
  models: string[]
  timeoutMs: number
  isDefault: boolean
  isEnabled: boolean
  status: string
  lastCheckedAt: Iso | null
  lastError: string | null
  consecutiveFailures?: number
  circuitOpenUntil: Iso | null
  hasApiKey?: boolean
  secretId?: string | null
  createdAt: Iso
  updatedAt?: Iso
}

export type SecretMetadata = {
  id: string
  name?: string
  purpose?: string
  status: string
  mask?: string | null
  encryptionKeyVersion?: number
  rotatedAt: Iso | null
  createdAt: Iso
}

// --------------------------------------------------------------- api keys

export type ApiKey = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  createdBy: { email: string; displayName: string | null } | null
  createdAt: Iso
  lastUsedAt: Iso | null
  expiresAt: Iso | null
  revokedAt: Iso | null
  status: "ACTIVE" | "EXPIRED" | "REVOKED"
}

export type ApiKeyCreated = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  expiresAt: Iso
  createdAt: Iso
  /** Returned exactly once. */
  key: string
}

// ------------------------------------------------------------------ audit

export type AuditEntry = {
  id: string
  seq: number
  action: string
  outcome: AuditOutcome
  actor: { id: string; email: string; displayName: string | null } | null
  actorType: string
  apiKeyId: string | null
  entityType: string | null
  entityId: string | null
  metadata: Record<string, unknown> | null
  ip: string | null
  userAgent: string | null
  requestId: string | null
  hash: string
  createdAt: Iso
}

export type AuditVerification = {
  valid: boolean
  checked?: number
  brokenAtSeq?: number | null
  message?: string
}

// ------------------------------------------------------------------- jobs

export type Job = {
  id: string
  type: string
  status: JobStatus
  attempts: number
  maxAttempts: number
  lastError: string | null
  nextRunAt: Iso | null
  startedAt: Iso | null
  finishedAt: Iso | null
  createdAt: Iso
}

// ---------------------------------------------------------- notifications

export type Notification = {
  id: string
  title: string
  body: string | null
  kind?: string
  tenantId: string | null
  readAt: Iso | null
  createdAt: Iso
}

// ----------------------------------------------------------- system health

export type SystemHealth = {
  status: "operational" | "degraded" | "down"
  checkedAt: Iso
  api: { startedAt: Iso; uptimeSeconds: number; nodeVersion: string; env: string }
  dependencies: Record<string, { ok: boolean; latencyMs?: number | null; error?: string; configured?: boolean }>
  workers: { alive: number; instances: Array<{ id: string; hostname: string | null; startedAt: Iso; lastBeatAt: Iso; processed: number; failed: number }> }
  queue: { counts: Record<string, number>; oldestQueuedAgeSeconds: number | null }
  connectors: Record<string, number>
  providers: Array<{ id: string; name: string; type: string; status: string; isEnabled: boolean; lastCheckedAt: Iso | null; lastError: string | null; circuitOpenUntil: Iso | null }>
}
