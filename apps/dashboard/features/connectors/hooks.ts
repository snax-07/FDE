"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { agentKeys } from "@/features/agents/keys"
import { connectorsApi } from "./api"
import { connectorKeys } from "./keys"
import type { ConnectorFilters, CreateConnectorInput, UpdateConnectorInput } from "./types"

export function useConnectors(t: string, filters: ConnectorFilters = {}) {
  return useQuery({
    queryKey: connectorKeys.list(t, filters),
    queryFn: () => connectorsApi.list(t, filters),
    // Status flips to OFFLINE on the server without any action from us.
    refetchInterval: 20_000,
  })
}

export function useConnector(t: string, id: string) {
  return useQuery({
    queryKey: connectorKeys.detail(t, id),
    queryFn: () => connectorsApi.get(t, id),
    refetchInterval: 15_000,
  })
}

export function useCreateConnector(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateConnectorInput) => connectorsApi.create(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: connectorKeys.all(t) }),
  })
}

export function useRegenerateEnrollment(t: string, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => connectorsApi.regenerateEnrollment(t, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: connectorKeys.detail(t, id) }),
  })
}

export function useUpdateConnector(t: string, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateConnectorInput) => connectorsApi.update(t, id, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: connectorKeys.detail(t, id) }),
  })
}

export function useRevokeConnector(t: string, id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => connectorsApi.revoke(t, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorKeys.all(t) })
      // Revoking fails this connector's runs and makes its edge agents unrunnable.
      void qc.invalidateQueries({ queryKey: agentKeys.all(t) })
    },
  })
}
