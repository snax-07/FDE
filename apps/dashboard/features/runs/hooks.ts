"use client"

import { useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Paged } from "@/features/shared/types"
import { agentKeys } from "@/features/agents/keys"
import { runsApi } from "./api"
import { runKeys } from "./keys"
import { isTerminalRun, type CreateRunInput, type Run, type RunDetail, type RunFilters, type RunLog } from "./types"

/** Poll only while something is actually moving; stop once everything is terminal. */
const listInterval = (rows: Run[] | undefined) =>
  rows?.some((r) => !isTerminalRun(r.status)) ? 4_000 : (false as const)

export function useRuns(t: string, filters: RunFilters = {}, live = true) {
  return useQuery({
    queryKey: runKeys.list(t, filters),
    queryFn: () => runsApi.list(t, filters),
    refetchInterval: (q) =>
      live ? listInterval((q.state.data as Paged<Run> | undefined)?.data) : false,
  })
}

export function useRun(t: string, id: string) {
  return useQuery({
    queryKey: runKeys.detail(t, id),
    queryFn: () => runsApi.get(t, id),
    refetchInterval: (q) => {
      const run = q.state.data as RunDetail | undefined
      return run && !isTerminalRun(run.status) ? 2_000 : false
    },
  })
}

/**
 * Tails a run's log. `seq` is monotonic per run, so the cursor is exact: no
 * gaps, no repeats. Polling stops the moment the run is terminal, so a
 * finished run costs nothing to leave open on screen.
 *
 * Lines accumulate in local state rather than in the query cache, because each
 * fetch returns only what is new — caching the response would replace the
 * transcript with its own tail.
 */
export function useRunLogs(t: string, runId: string, live: boolean) {
  const [logs, setLogs] = useState<RunLog[]>([])
  const cursor = useRef(0)

  const query = useQuery({
    queryKey: runKeys.logs(t, runId),
    refetchInterval: live ? 2_000 : false,
    queryFn: async () => {
      const { logs: fresh, page } = await runsApi.logsAfter(t, runId, cursor.current)
      if (fresh.length) {
        cursor.current = fresh[fresh.length - 1].seq
        setLogs((prev) => [...prev, ...fresh])
      }
      return page
    },
  })

  return { logs, query }
}

export function useCreateRun(t: string, agentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateRunInput) => runsApi.create(t, agentId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: runKeys.all(t) })
      void qc.invalidateQueries({ queryKey: agentKeys.detail(t, agentId) })
    },
  })
}

export function useCancelRun(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => runsApi.cancel(t, id),
    onSuccess: (data) => {
      qc.setQueryData(runKeys.detail(t, data.id), data)
      void qc.invalidateQueries({ queryKey: runKeys.all(t) })
    },
  })
}
