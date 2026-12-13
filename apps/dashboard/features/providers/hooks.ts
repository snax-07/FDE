"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { providersApi } from "./api"
import { providerKeys } from "./keys"
import type { ProviderInput } from "./types"

export function useProviders(t: string) {
  return useQuery({ queryKey: providerKeys.list(t), queryFn: () => providersApi.list(t) })
}

export function useSecrets(t: string) {
  return useQuery({ queryKey: providerKeys.secrets(t), queryFn: () => providersApi.secrets(t) })
}

/** Create when `id` is absent, update when it is present — one form, one hook. */
export function useSaveProvider(t: string, id?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ProviderInput) =>
      id ? providersApi.update(t, id, body) : providersApi.create(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: providerKeys.all(t) }),
  })
}

export function useDeleteProvider(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => providersApi.remove(t, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: providerKeys.all(t) })
      void qc.invalidateQueries({ queryKey: providerKeys.secrets(t) })
    },
  })
}

export function useTestProvider(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => providersApi.test(t, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: providerKeys.all(t) }),
  })
}
