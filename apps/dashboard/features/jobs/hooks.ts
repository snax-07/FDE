"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { jobsApi } from "./api"
import { jobKeys } from "./keys"
import type { JobAction, JobFilters } from "./types"

/** The queue moves on its own, so this one polls regardless of state. */
export function useJobs(t: string, filters: JobFilters = {}) {
  return useQuery({
    queryKey: jobKeys.list(t, filters),
    queryFn: () => jobsApi.list(t, filters),
    refetchInterval: 10_000,
  })
}

export function useJobAction(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: JobAction }) => jobsApi.act(t, id, action),
    onSuccess: () => void qc.invalidateQueries({ queryKey: jobKeys.all(t) }),
  })
}
