"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiKeysApi } from "./api"
import { apiKeyKeys } from "./keys"
import type { CreateApiKeyInput } from "./types"

export function useApiKeys(t: string) {
  return useQuery({ queryKey: apiKeyKeys.list(t), queryFn: () => apiKeysApi.list(t) })
}

export function useCreateApiKey(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateApiKeyInput) => apiKeysApi.create(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: apiKeyKeys.all(t) }),
  })
}

export function useRevokeApiKey(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiKeysApi.revoke(t, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: apiKeyKeys.all(t) }),
  })
}
