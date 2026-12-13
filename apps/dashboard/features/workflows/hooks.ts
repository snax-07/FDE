"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { executionKeys } from "@/features/executions/keys"
import { workflowsApi } from "./api"
import { workflowKeys } from "./keys"
import type { WorkflowAction, WorkflowFilters, WorkflowInput } from "./types"

export function useWorkflows(t: string, filters: WorkflowFilters = {}) {
  return useQuery({
    queryKey: workflowKeys.list(t, filters),
    queryFn: () => workflowsApi.list(t, filters),
  })
}

export function useWorkflow(t: string, id: string) {
  return useQuery({ queryKey: workflowKeys.detail(t, id), queryFn: () => workflowsApi.get(t, id) })
}

export function useSaveWorkflow(t: string, id?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: WorkflowInput) =>
      id ? workflowsApi.update(t, id, body) : workflowsApi.create(t, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(t) })
    },
  })
}

export function useWorkflowStatus(t: string, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (action: WorkflowAction) => workflowsApi.setStatus(t, id, action),
    onSuccess: () => void qc.invalidateQueries({ queryKey: workflowKeys.all(t) }),
  })
}

export function useExecuteWorkflow(t: string, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { input: { prompt: string }; idempotencyKey?: string }) =>
      workflowsApi.execute(t, id, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: executionKeys.all(t) }),
  })
}
