"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Paged } from "@/features/shared/types"
import { executionsApi } from "./api"
import { executionKeys } from "./keys"
import { isTerminalExecution, type Execution, type ExecutionDetail, type ExecutionFilters } from "./types"

export function useExecutions(t: string, filters: ExecutionFilters = {}) {
  return useQuery({
    queryKey: executionKeys.list(t, filters),
    queryFn: () => executionsApi.list(t, filters),
    refetchInterval: (q) => {
      const rows = (q.state.data as Paged<Execution> | undefined)?.data ?? []
      return rows.some((e) => !isTerminalExecution(e.status)) ? 5_000 : false
    },
  })
}

export function useExecution(t: string, id: string) {
  return useQuery({
    queryKey: executionKeys.detail(t, id),
    queryFn: () => executionsApi.get(t, id),
    refetchInterval: (q) => {
      const e = q.state.data as ExecutionDetail | undefined
      return e && !isTerminalExecution(e.status) ? 3_000 : false
    },
  })
}

export function useCancelExecution(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => executionsApi.cancel(t, id),
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: executionKeys.detail(t, id) })
      void qc.invalidateQueries({ queryKey: executionKeys.all(t) })
    },
  })
}
