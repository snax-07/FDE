"use client"

/**
 * React Query hooks for all tenant-scoped resources.
 * Each hook is typed, handles loading/error states, and invalidates
 * the right cache keys on mutation.
 */

import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query"
import {
  listAgents,
  getAgent,
  createAgent,
  updateAgent,
  deleteAgent,
  publishAgent,
  listAgentRuns,
  triggerAgentRun,
  type CreateAgentInput,
  type UpdateAgentInput,
} from "@/lib/services/agents-service"
import {
  listRuns,
  getRun,
  cancelRun,
  listRunLogs,
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  triggerWorkflow,
  listWorkflowExecutions,
  listApprovals,
  decideApproval,
  listConnectors,
  getConnector,
  createConnector,
  revokeConnector,
  rotateConnectorKey,
  listProviders,
  getProvider,
  createProvider,
  updateProvider,
  deleteProvider,
  listSecrets,
  listApiKeys,
  createApiKey,
  revokeApiKey,
  listAuditEntries,
  verifyAuditChain,
  listJobs,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getSystemHealth,
} from "@/lib/services/resource-service"
import type {
  Agent,
  Workflow,
  Connector,
  Provider,
  Run,
} from "@/lib/api/types"

// ---------------------------------------------------------------- Query keys

export const workspaceKeys = {
  agents: (tid: string, opts?: object) => [tid, "agents", opts] as const,
  agent: (tid: string, aid: string) => [tid, "agents", aid] as const,
  agentRuns: (tid: string, aid: string, opts?: object) => [tid, "agents", aid, "runs", opts] as const,

  runs: (tid: string, opts?: object) => [tid, "runs", opts] as const,
  run: (tid: string, rid: string) => [tid, "runs", rid] as const,
  runLogs: (tid: string, rid: string) => [tid, "runs", rid, "logs"] as const,

  workflows: (tid: string, opts?: object) => [tid, "workflows", opts] as const,
  workflow: (tid: string, wid: string) => [tid, "workflows", wid] as const,
  workflowExecutions: (tid: string, wid: string) => [tid, "workflows", wid, "executions"] as const,
  approvals: (tid: string, opts?: object) => [tid, "approvals", opts] as const,

  connectors: (tid: string, opts?: object) => [tid, "connectors", opts] as const,
  connector: (tid: string, cid: string) => [tid, "connectors", cid] as const,

  providers: (tid: string) => [tid, "providers"] as const,
  provider: (tid: string, pid: string) => [tid, "providers", pid] as const,
  secrets: (tid: string) => [tid, "secrets"] as const,

  apiKeys: (tid: string, opts?: object) => [tid, "api-keys", opts] as const,

  audit: (tid: string, opts?: object) => [tid, "audit", opts] as const,

  jobs: (tid: string, opts?: object) => [tid, "jobs", opts] as const,

  notifications: (tid: string, opts?: object) => [tid, "notifications", opts] as const,

  systemHealth: ["system-health"] as const,
}

// ==================================================================== Agents

export function useAgents(tenantId: string, opts: { page?: number; pageSize?: number; status?: string; search?: string; enabled?: boolean } = {}) {
  const { enabled = !!tenantId, ...queryOpts } = opts
  return useQuery({
    queryKey: workspaceKeys.agents(tenantId, queryOpts),
    queryFn: () => listAgents(tenantId, queryOpts),
    enabled,
  })
}

export function useAgent(tenantId: string, agentId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.agent(tenantId, agentId ?? ""),
    queryFn: () => getAgent(tenantId, agentId!),
    enabled: !!tenantId && !!agentId,
  })
}

export function useCreateAgent(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateAgentInput) => createAgent(tenantId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "agents"] }) },
  })
}

export function useUpdateAgent(tenantId: string, agentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateAgentInput) => updateAgent(tenantId, agentId, input),
    onSuccess: (updated) => {
      qc.setQueryData(workspaceKeys.agent(tenantId, agentId), updated)
      qc.invalidateQueries({ queryKey: [tenantId, "agents"] })
    },
  })
}

export function useDeleteAgent(tenantId: string, agentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => deleteAgent(tenantId, agentId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "agents"] }) },
  })
}

export function usePublishAgent(tenantId: string, agentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => publishAgent(tenantId, agentId),
    onSuccess: (updated) => {
      qc.setQueryData(workspaceKeys.agent(tenantId, agentId), updated)
    },
  })
}

export function useTriggerAgentRun(tenantId: string, agentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { prompt: string; context?: Record<string, unknown>; idempotencyKey?: string }) =>
      triggerAgentRun(tenantId, agentId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [tenantId, "runs"] })
      qc.invalidateQueries({ queryKey: workspaceKeys.agentRuns(tenantId, agentId) })
    },
  })
}

// ===================================================================== Runs

export function useRuns(tenantId: string, opts: { page?: number; pageSize?: number; agentId?: string; status?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.runs(tenantId, opts),
    queryFn: () => listRuns(tenantId, opts),
    enabled: !!tenantId,
    refetchInterval: (query) => {
      // Poll while any run is in an active state
      const data = query.state.data
      const hasActive = data?.data.some((r) => r.status === "RUNNING" || r.status === "QUEUED")
      return hasActive ? 5_000 : false
    },
  })
}

export function useRun(tenantId: string, runId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.run(tenantId, runId ?? ""),
    queryFn: () => getRun(tenantId, runId!),
    enabled: !!tenantId && !!runId,
    refetchInterval: (query) => {
      const run = query.state.data
      const active = run && (run.status === "RUNNING" || run.status === "QUEUED" || run.status === "WAITING_FOR_APPROVAL")
      return active ? 3_000 : false
    },
  })
}

export function useCancelRun(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (runId: string) => cancelRun(tenantId, runId),
    onSuccess: (_, runId) => {
      qc.invalidateQueries({ queryKey: workspaceKeys.run(tenantId, runId) })
      qc.invalidateQueries({ queryKey: [tenantId, "runs"] })
    },
  })
}

export function useRunLogs(tenantId: string, runId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.runLogs(tenantId, runId ?? ""),
    queryFn: () => listRunLogs(tenantId, runId!),
    enabled: !!tenantId && !!runId,
    refetchInterval: 5_000,
  })
}

// ================================================================= Workflows

export function useWorkflows(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.workflows(tenantId, opts),
    queryFn: () => listWorkflows(tenantId, opts),
    enabled: !!tenantId,
  })
}

export function useWorkflow(tenantId: string, workflowId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.workflow(tenantId, workflowId ?? ""),
    queryFn: () => getWorkflow(tenantId, workflowId!),
    enabled: !!tenantId && !!workflowId,
  })
}

export function useCreateWorkflow(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof createWorkflow>[1]) => createWorkflow(tenantId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "workflows"] }) },
  })
}

export function useUpdateWorkflow(tenantId: string, workflowId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof updateWorkflow>[2]) => updateWorkflow(tenantId, workflowId, input),
    onSuccess: (updated) => {
      qc.setQueryData(workspaceKeys.workflow(tenantId, workflowId), updated)
      qc.invalidateQueries({ queryKey: [tenantId, "workflows"] })
    },
  })
}

export function useDeleteWorkflow(tenantId: string, workflowId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => deleteWorkflow(tenantId, workflowId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "workflows"] }) },
  })
}

export function useTriggerWorkflow(tenantId: string, workflowId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input?: Record<string, unknown>) => triggerWorkflow(tenantId, workflowId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: workspaceKeys.workflowExecutions(tenantId, workflowId) })
    },
  })
}

export function useWorkflowExecutions(tenantId: string, workflowId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.workflowExecutions(tenantId, workflowId ?? ""),
    queryFn: () => listWorkflowExecutions(tenantId, workflowId!),
    enabled: !!tenantId && !!workflowId,
  })
}

export function useApprovals(tenantId: string, opts: { status?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.approvals(tenantId, opts),
    queryFn: () => listApprovals(tenantId, opts),
    enabled: !!tenantId,
    refetchInterval: 15_000,
  })
}

export function useDecideApproval(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ approvalId, decision, reason }: { approvalId: string; decision: "approve" | "reject"; reason?: string }) =>
      decideApproval(tenantId, approvalId, decision, reason),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "approvals"] }) },
  })
}

// ================================================================ Connectors

export function useConnectors(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.connectors(tenantId, opts),
    queryFn: () => listConnectors(tenantId, opts),
    enabled: !!tenantId,
    refetchInterval: 30_000,
  })
}

export function useConnector(tenantId: string, connectorId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.connector(tenantId, connectorId ?? ""),
    queryFn: () => getConnector(tenantId, connectorId!),
    enabled: !!tenantId && !!connectorId,
    refetchInterval: 15_000,
  })
}

export function useCreateConnector(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof createConnector>[1]) => createConnector(tenantId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "connectors"] }) },
  })
}

export function useRevokeConnector(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (connectorId: string) => revokeConnector(tenantId, connectorId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "connectors"] }) },
  })
}

export function useRotateConnectorKey(tenantId: string, connectorId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (publicKey: string) => rotateConnectorKey(tenantId, connectorId, publicKey),
    onSuccess: () => { qc.invalidateQueries({ queryKey: workspaceKeys.connector(tenantId, connectorId) }) },
  })
}

// ================================================================= Providers

export function useProviders(tenantId: string) {
  return useQuery({
    queryKey: workspaceKeys.providers(tenantId),
    queryFn: () => listProviders(tenantId),
    enabled: !!tenantId,
  })
}

export function useProvider(tenantId: string, providerId: string | null | undefined) {
  return useQuery({
    queryKey: workspaceKeys.provider(tenantId, providerId ?? ""),
    queryFn: () => getProvider(tenantId, providerId!),
    enabled: !!tenantId && !!providerId,
  })
}

export function useCreateProvider(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof createProvider>[1]) => createProvider(tenantId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: workspaceKeys.providers(tenantId) }) },
  })
}

export function useUpdateProvider(tenantId: string, providerId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof updateProvider>[2]) => updateProvider(tenantId, providerId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: workspaceKeys.providers(tenantId) }) },
  })
}

export function useDeleteProvider(tenantId: string, providerId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => deleteProvider(tenantId, providerId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: workspaceKeys.providers(tenantId) }) },
  })
}

export function useSecrets(tenantId: string) {
  return useQuery({
    queryKey: workspaceKeys.secrets(tenantId),
    queryFn: () => listSecrets(tenantId),
    enabled: !!tenantId,
  })
}

// ================================================================= API Keys

export function useApiKeys(tenantId: string, opts: { page?: number; status?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.apiKeys(tenantId, opts),
    queryFn: () => listApiKeys(tenantId, opts),
    enabled: !!tenantId,
  })
}

export function useCreateApiKey(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof createApiKey>[1]) => createApiKey(tenantId, input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "api-keys"] }) },
  })
}

export function useRevokeApiKey(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (keyId: string) => revokeApiKey(tenantId, keyId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "api-keys"] }) },
  })
}

// ==================================================================== Audit

export function useAuditEntries(tenantId: string, opts: { page?: number; pageSize?: number; action?: string; from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.audit(tenantId, opts),
    queryFn: () => listAuditEntries(tenantId, opts),
    enabled: !!tenantId,
  })
}

export function useAuditVerification(tenantId: string | null | undefined) {
  return useQuery({
    queryKey: [tenantId, "audit", "verify"],
    queryFn: () => verifyAuditChain(tenantId!),
    enabled: !!tenantId,
    staleTime: 5 * 60_000,
  })
}

// ===================================================================== Jobs

export function useJobs(tenantId: string, opts: { page?: number; status?: string; type?: string } = {}) {
  return useQuery({
    queryKey: workspaceKeys.jobs(tenantId, opts),
    queryFn: () => listJobs(tenantId, opts),
    enabled: !!tenantId,
    refetchInterval: 10_000,
  })
}

// ============================================================= Notifications

export function useNotifications(tenantId: string, opts: { unreadOnly?: boolean } = {}) {
  return useQuery({
    queryKey: workspaceKeys.notifications(tenantId, opts),
    queryFn: () => listNotifications(tenantId, opts),
    enabled: !!tenantId,
    refetchInterval: 60_000,
  })
}

export function useMarkNotificationRead(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (notificationId: string) => markNotificationRead(tenantId, notificationId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "notifications"] }) },
  })
}

export function useMarkAllNotificationsRead(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => markAllNotificationsRead(tenantId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [tenantId, "notifications"] }) },
  })
}

// ============================================================ System Health

export function useSystemHealth() {
  return useQuery({
    queryKey: workspaceKeys.systemHealth,
    queryFn: getSystemHealth,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}
