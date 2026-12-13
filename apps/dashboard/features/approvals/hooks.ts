"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { executionKeys } from "@/features/executions/keys"
import { tenantKeys } from "@/features/tenant/keys"
import { approvalsApi } from "./api"
import { approvalKeys } from "./keys"
import type { ApprovalStatus, DecideApprovalInput } from "./types"

export function useApprovals(t: string, status?: ApprovalStatus) {
  return useQuery({
    queryKey: approvalKeys.list(t, status),
    queryFn: () => approvalsApi.list(t, status),
    refetchInterval: 30_000,
  })
}

export function useDecideApproval(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision, note }: DecideApprovalInput) => approvalsApi.decide(t, id, decision, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: approvalKeys.all(t) })
      // A decision moves the workflow on, and the overview counts pending gates.
      void qc.invalidateQueries({ queryKey: executionKeys.all(t) })
      void qc.invalidateQueries({ queryKey: tenantKeys.overview(t) })
    },
  })
}
