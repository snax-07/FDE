"use client"

import { useCallback, useState, useEffect } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/hooks/use-auth"
import {
  listTenants,
  getTenant,
  createTenant,
  updateTenant,
  deleteTenant,
  getTenantOverview,
  listMembers,
  listRoles,
  updateMemberRole,
  removeMember,
  listInvitations,
  sendInvitation,
  revokeInvitation,
  type CreateTenantInput,
  type UpdateTenantInput,
  type ListMembersOptions,
} from "@/lib/services/tenant-service"
import type { Tenant } from "@/lib/api/types"

// ---------------------------------------------------------------- Query keys

export const tenantKeys = {
  all: ["tenants"] as const,
  list: (opts?: object) => ["tenants", "list", opts] as const,
  detail: (id: string) => ["tenants", "detail", id] as const,
  overview: (id: string) => ["tenants", "overview", id] as const,
  members: (id: string, opts?: object) => ["tenants", id, "members", opts] as const,
  roles: (id: string) => ["tenants", id, "roles"] as const,
  invitations: (id: string) => ["tenants", id, "invitations"] as const,
}

// --------------------------------------------------------- Selected tenant

const SELECTED_KEY = "fo_selected_tenant"

export function useSelectedTenant(initialTenantId?: string) {
  const [selectedTenantId, setSelectedTenantIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return initialTenantId ?? null
    return initialTenantId ?? window.sessionStorage.getItem(SELECTED_KEY) ?? null
  })

  // Sync to sessionStorage
  const setSelectedTenantId = useCallback((id: string) => {
    setSelectedTenantIdState(id)
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SELECTED_KEY, id)
    }
  }, [])

  // If initialTenantId arrives after hydration, honour it
  useEffect(() => {
    if (initialTenantId && initialTenantId !== selectedTenantId) {
      setSelectedTenantId(initialTenantId)
    }
  }, [initialTenantId]) // eslint-disable-line react-hooks/exhaustive-deps

  return { selectedTenantId, setSelectedTenantId }
}

// ------------------------------------------------------------- Query hooks

export function useTenants(opts: { page?: number; pageSize?: number; search?: string; enabled?: boolean } = {}) {
  const { enabled = true, ...queryOpts } = opts
  return useQuery({
    queryKey: tenantKeys.list(queryOpts),
    queryFn: () => listTenants(queryOpts),
    enabled,
  })
}

export function useTenant(id: string | null | undefined) {
  return useQuery({
    queryKey: tenantKeys.detail(id ?? ""),
    queryFn: () => getTenant(id!),
    enabled: !!id,
  })
}

export function useTenantOverview(id: string | null | undefined) {
  return useQuery({
    queryKey: tenantKeys.overview(id ?? ""),
    queryFn: () => getTenantOverview(id!),
    enabled: !!id,
    staleTime: 60_000,
  })
}

export function useMembers(tenantId: string | null | undefined, opts: ListMembersOptions = {}) {
  return useQuery({
    queryKey: tenantKeys.members(tenantId ?? "", opts),
    queryFn: () => listMembers(tenantId!, opts),
    enabled: !!tenantId,
  })
}

export function useRoles(tenantId: string | null | undefined) {
  return useQuery({
    queryKey: tenantKeys.roles(tenantId ?? ""),
    queryFn: () => listRoles(tenantId!),
    enabled: !!tenantId,
  })
}

export function useInvitations(tenantId: string | null | undefined) {
  return useQuery({
    queryKey: tenantKeys.invitations(tenantId ?? ""),
    queryFn: () => listInvitations(tenantId!),
    enabled: !!tenantId,
  })
}

// ------------------------------------------------------------ Mutation hooks

export function useCreateTenant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTenantInput) => createTenant(input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.all }) },
  })
}

export function useUpdateTenant(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateTenantInput) => updateTenant(id, input),
    onSuccess: (updated) => {
      qc.setQueryData(tenantKeys.detail(id), updated)
      qc.invalidateQueries({ queryKey: tenantKeys.list() })
    },
  })
}

export function useDeleteTenant(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => deleteTenant(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.all }) },
  })
}

export function useUpdateMemberRole(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, roleKey }: { userId: string; roleKey: string }) =>
      updateMemberRole(tenantId, userId, roleKey),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.members(tenantId) }) },
  })
}

export function useRemoveMember(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeMember(tenantId, userId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.members(tenantId) }) },
  })
}

export function useSendInvitation(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ email, roleKey }: { email: string; roleKey: string }) =>
      sendInvitation(tenantId, email, roleKey),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.invitations(tenantId) }) },
  })
}

export function useRevokeInvitation(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (invitationId: string) => revokeInvitation(tenantId, invitationId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: tenantKeys.invitations(tenantId) }) },
  })
}

// Backwards compat shim used by TenantWorkspace / TenantList
export function useTenantMeta() {
  const { identity } = useAuth()
  const defaultId = identity?.defaultTenantId
  const { data: tenantsData, isLoading } = useTenants({ enabled: !!identity })
  const { data: overviewData } = useTenantOverview(defaultId)

  return {
    tenants: tenantsData?.data ?? [],
    tenantMeta: {
      tenantCount: tenantsData?.meta.total ?? 0,
      activeTenants: tenantsData?.data.filter((t) => t.status === "active").length ?? 0,
      pendingApprovals: 0,
      invitations: 0,
    },
    isLoading,
    metadata: async () => {},
    allTenants: async () => tenantsData?.data ?? [],
    selectedTab: "ow",
    setSelectedTab: () => {},
    approvals: undefined,
    invitations: undefined,
    setTenantMeta: () => {},
  }
}
