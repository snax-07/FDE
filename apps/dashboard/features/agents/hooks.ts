"use client"

import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query"
import { runKeys } from "@/features/runs/keys"
import { agentsApi } from "./api"
import { agentKeys } from "./keys"
import type {
  AgentAction,
  AgentDetail,
  AgentFilters,
  AgentVersionInput,
  CreateAgentInput,
  UpdateAgentInput,
} from "./types"

export function useAgents(t: string, filters: AgentFilters = {}) {
  return useQuery({
    queryKey: agentKeys.list(t, filters),
    queryFn: () => agentsApi.list(t, filters),
  })
}

export function useAgent(t: string, id: string, options?: Partial<UseQueryOptions<AgentDetail>>) {
  return useQuery({
    queryKey: agentKeys.detail(t, id),
    queryFn: () => agentsApi.get(t, id),
    ...options,
  })
}

export function useAgentVersions(t: string, id: string, enabled = true) {
  return useQuery({
    queryKey: agentKeys.versions(t, id),
    queryFn: () => agentsApi.versions(t, id),
    enabled,
  })
}

/** Everything that changes one agent invalidates the same three things. */
function useInvalidateAgent(t: string, id: string) {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: agentKeys.detail(t, id) })
    void qc.invalidateQueries({ queryKey: agentKeys.versions(t, id) })
    void qc.invalidateQueries({ queryKey: agentKeys.all(t) })
  }
}

export function useCreateAgent(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateAgentInput) => agentsApi.create(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: agentKeys.all(t) }),
  })
}

export function useUpdateAgent(t: string, id: string) {
  const invalidate = useInvalidateAgent(t, id)
  return useMutation({
    mutationFn: (body: UpdateAgentInput) => agentsApi.update(t, id, body),
    onSuccess: invalidate,
  })
}

export function useCreateVersion(t: string, id: string) {
  const invalidate = useInvalidateAgent(t, id)
  return useMutation({
    mutationFn: (body: AgentVersionInput) => agentsApi.addVersion(t, id, body),
    onSuccess: invalidate,
  })
}

export function usePublishVersion(t: string, id: string) {
  const invalidate = useInvalidateAgent(t, id)
  return useMutation({
    mutationFn: (version: number) => agentsApi.publish(t, id, version),
    onSuccess: invalidate,
  })
}

export function useAgentAction(t: string, id: string) {
  const qc = useQueryClient()
  const invalidate = useInvalidateAgent(t, id)
  return useMutation({
    mutationFn: (action: AgentAction) => agentsApi.action(t, id, action),
    onSuccess: () => {
      invalidate()
      // Archiving cancels queued runs server-side, so the run list is stale too.
      void qc.invalidateQueries({ queryKey: runKeys.all(t) })
    },
  })
}
