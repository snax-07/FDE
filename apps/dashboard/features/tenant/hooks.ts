"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { tenantApi } from "./api"
import { tenantKeys } from "./keys"
import type { CreateTenantInput, TenantLifecycleInput, UpdateTenantInput } from "./types"

export function useTenants() {
  return useQuery({ queryKey: tenantKeys.list(), queryFn: () => tenantApi.list() })
}

export function useTenant(t: string) {
  return useQuery({ queryKey: tenantKeys.detail(t), queryFn: () => tenantApi.get(t), staleTime: 60_000 })
}

export function useTenantOverview(t: string) {
  return useQuery({
    queryKey: tenantKeys.overview(t),
    queryFn: () => tenantApi.overview(t),
    refetchInterval: 30_000,
  })
}

export function useSystemHealth(t: string) {
  return useQuery({
    queryKey: tenantKeys.health(t),
    queryFn: () => tenantApi.health(t),
    refetchInterval: 30_000,
  })
}

export function useTenantSettings(t: string) {
  return useQuery({ queryKey: tenantKeys.settings(t), queryFn: () => tenantApi.settings(t) })
}

export function useCreateTenant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateTenantInput) => tenantApi.create(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tenantKeys.list() })
      void qc.invalidateQueries({ queryKey: ["me"] })
    },
  })
}

export function useUpdateTenant(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateTenantInput) => tenantApi.update(t, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tenantKeys.detail(t) })
      void qc.invalidateQueries({ queryKey: tenantKeys.list() })
    },
  })
}

export function useUpdateSettings(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, number | null>) => tenantApi.updateSettings(t, body),
    onSuccess: (data) => qc.setQueryData(tenantKeys.settings(t), data),
  })
}

export function useTenantLifecycle(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: TenantLifecycleInput) => tenantApi.lifecycle(t, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tenantKeys.detail(t) })
      void qc.invalidateQueries({ queryKey: tenantKeys.list() })
    },
  })
}
