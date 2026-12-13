/**
 * Resource service — wrappers for all remaining tenant-scoped resources:
 * runs, workflows, connectors, providers, secrets, API keys, audit, jobs, notifications.
 */
import { api, apiList } from "@/lib/api/client"
import type {
  Run,
  RunLog,
  Workflow,
  WorkflowExecution,
  Approval,
  Connector,
  ConnectorCreated,
  Provider,
  SecretMetadata,
  ApiKey,
  ApiKeyCreated,
  AuditEntry,
  AuditVerification,
  Job,
  Notification,
  SystemHealth,
} from "@/lib/api/types"

// ------------------------------------------------------------------- runs

export async function listRuns(tenantId: string, opts: { page?: number; pageSize?: number; agentId?: string; status?: string } = {}) {
  return apiList<Run>(`/tenants/${encodeURIComponent(tenantId)}/runs`, { query: opts })
}

export async function getRun(tenantId: string, runId: string): Promise<Run> {
  return api<Run>(`/tenants/${encodeURIComponent(tenantId)}/runs/${encodeURIComponent(runId)}`)
}

export async function cancelRun(tenantId: string, runId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" })
}

export async function listRunLogs(tenantId: string, runId: string, opts: { cursor?: string; limit?: number } = {}) {
  return apiList<RunLog>(`/tenants/${encodeURIComponent(tenantId)}/runs/${encodeURIComponent(runId)}/logs`, { query: opts })
}

// -------------------------------------------------------------- workflows

export async function listWorkflows(tenantId: string, opts: { page?: number; pageSize?: number; status?: string } = {}) {
  return apiList<Workflow>(`/tenants/${encodeURIComponent(tenantId)}/workflows`, { query: opts })
}

export async function getWorkflow(tenantId: string, workflowId: string): Promise<Workflow> {
  return api<Workflow>(`/tenants/${encodeURIComponent(tenantId)}/workflows/${encodeURIComponent(workflowId)}`)
}

export async function createWorkflow(tenantId: string, input: { name: string; description?: string; definition: Workflow["definition"] }): Promise<Workflow> {
  return api<Workflow>(`/tenants/${encodeURIComponent(tenantId)}/workflows`, { method: "POST", body: input })
}

export async function updateWorkflow(tenantId: string, workflowId: string, input: Partial<Pick<Workflow, "name" | "description" | "status" | "definition">>): Promise<Workflow> {
  return api<Workflow>(`/tenants/${encodeURIComponent(tenantId)}/workflows/${encodeURIComponent(workflowId)}`, { method: "PATCH", body: input })
}

export async function deleteWorkflow(tenantId: string, workflowId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/workflows/${encodeURIComponent(workflowId)}`, { method: "DELETE" })
}

export async function triggerWorkflow(tenantId: string, workflowId: string, input?: Record<string, unknown>): Promise<WorkflowExecution> {
  return api<WorkflowExecution>(`/tenants/${encodeURIComponent(tenantId)}/workflows/${encodeURIComponent(workflowId)}/trigger`, { method: "POST", body: { input } })
}

export async function listWorkflowExecutions(tenantId: string, workflowId: string, opts: { page?: number; pageSize?: number } = {}) {
  return apiList<WorkflowExecution>(`/tenants/${encodeURIComponent(tenantId)}/workflows/${encodeURIComponent(workflowId)}/executions`, { query: opts })
}

export async function listApprovals(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return apiList<Approval>(`/tenants/${encodeURIComponent(tenantId)}/approvals`, { query: opts })
}

export async function decideApproval(tenantId: string, approvalId: string, decision: "approve" | "reject", reason?: string): Promise<Approval> {
  return api<Approval>(`/tenants/${encodeURIComponent(tenantId)}/approvals/${encodeURIComponent(approvalId)}`, {
    method: "PATCH",
    body: { decision, reason },
  })
}

// ------------------------------------------------------------- connectors

export async function listConnectors(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return apiList<Connector>(`/tenants/${encodeURIComponent(tenantId)}/connectors`, { query: opts })
}

export async function getConnector(tenantId: string, connectorId: string): Promise<Connector> {
  return api<Connector>(`/tenants/${encodeURIComponent(tenantId)}/connectors/${encodeURIComponent(connectorId)}`)
}

export async function createConnector(tenantId: string, input: { name: string; description?: string; capabilities?: string[] }): Promise<ConnectorCreated> {
  return api<ConnectorCreated>(`/tenants/${encodeURIComponent(tenantId)}/connectors`, { method: "POST", body: input })
}

export async function revokeConnector(tenantId: string, connectorId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/connectors/${encodeURIComponent(connectorId)}/revoke`, { method: "POST" })
}

export async function rotateConnectorKey(tenantId: string, connectorId: string, publicKey: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/connectors/${encodeURIComponent(connectorId)}/rotate-key`, {
    method: "POST",
    body: { publicKey },
  })
}

// --------------------------------------------------------------- providers

export async function listProviders(tenantId: string) {
  return apiList<Provider>(`/tenants/${encodeURIComponent(tenantId)}/providers`)
}

export async function getProvider(tenantId: string, providerId: string): Promise<Provider> {
  return api<Provider>(`/tenants/${encodeURIComponent(tenantId)}/providers/${encodeURIComponent(providerId)}`)
}

export async function createProvider(tenantId: string, input: { name: string; type: string; apiKey?: string; baseUrl?: string; defaultModel?: string; models?: string[]; timeoutMs?: number }): Promise<Provider> {
  return api<Provider>(`/tenants/${encodeURIComponent(tenantId)}/providers`, { method: "POST", body: input })
}

export async function updateProvider(tenantId: string, providerId: string, input: { name?: string; apiKey?: string; baseUrl?: string; defaultModel?: string; timeoutMs?: number; isDefault?: boolean; isEnabled?: boolean }): Promise<Provider> {
  return api<Provider>(`/tenants/${encodeURIComponent(tenantId)}/providers/${encodeURIComponent(providerId)}`, { method: "PATCH", body: input })
}

export async function deleteProvider(tenantId: string, providerId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/providers/${encodeURIComponent(providerId)}`, { method: "DELETE" })
}

export async function listSecrets(tenantId: string) {
  return apiList<SecretMetadata>(`/tenants/${encodeURIComponent(tenantId)}/secrets`)
}

// ---------------------------------------------------------------- api keys

export async function listApiKeys(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return apiList<ApiKey>(`/tenants/${encodeURIComponent(tenantId)}/api-keys`, { query: opts })
}

export async function createApiKey(tenantId: string, input: { name: string; scopes: string[]; expiresInDays?: number }): Promise<ApiKeyCreated> {
  return api<ApiKeyCreated>(`/tenants/${encodeURIComponent(tenantId)}/api-keys`, { method: "POST", body: input })
}

export async function revokeApiKey(tenantId: string, keyId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/api-keys/${encodeURIComponent(keyId)}/revoke`, { method: "POST" })
}

// ------------------------------------------------------------------ audit

export async function listAuditEntries(tenantId: string, opts: { page?: number; pageSize?: number; action?: string; actorId?: string; from?: string; to?: string } = {}) {
  return apiList<AuditEntry>(`/tenants/${encodeURIComponent(tenantId)}/audit`, { query: opts })
}

export async function verifyAuditChain(tenantId: string): Promise<AuditVerification> {
  return api<AuditVerification>(`/tenants/${encodeURIComponent(tenantId)}/audit/verify`)
}

// -------------------------------------------------------------------- jobs

export async function listJobs(tenantId: string, opts: { page?: number; status?: string; type?: string } = {}) {
  return apiList<Job>(`/tenants/${encodeURIComponent(tenantId)}/jobs`, { query: opts })
}

// -------------------------------------------------------------- notifications

export async function listNotifications(tenantId: string, opts: { page?: number; unreadOnly?: boolean } = {}) {
  return apiList<Notification>(`/tenants/${encodeURIComponent(tenantId)}/notifications`, {
    query: { page: opts.page, unreadOnly: opts.unreadOnly },
  })
}

export async function markNotificationRead(tenantId: string, notificationId: string): Promise<Notification> {
  return api<Notification>(`/tenants/${encodeURIComponent(tenantId)}/notifications/${encodeURIComponent(notificationId)}/read`, { method: "POST" })
}

export async function markAllNotificationsRead(tenantId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/notifications/read-all`, { method: "POST" })
}

// ------------------------------------------------------------- system health

export async function getSystemHealth(): Promise<SystemHealth> {
  return api<SystemHealth>("/health")
}
