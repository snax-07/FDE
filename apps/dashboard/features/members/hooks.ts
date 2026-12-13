"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { membersApi } from "./api"
import { memberKeys } from "./keys"
import type { MemberFilters, RoleInput } from "./types"

export function useMembers(t: string, filters: MemberFilters = {}) {
  return useQuery({ queryKey: memberKeys.list(t, filters), queryFn: () => membersApi.list(t, filters) })
}

export function useRoles(t: string) {
  return useQuery({ queryKey: memberKeys.roles(t), queryFn: () => membersApi.roles(t) })
}

export function useInvitations(t: string) {
  return useQuery({ queryKey: memberKeys.invitations(t), queryFn: () => membersApi.invitations(t) })
}

export function useChangeMemberRole(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ membershipId, roleId }: { membershipId: string; roleId: string }) =>
      membersApi.changeRole(t, membershipId, roleId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: memberKeys.all(t) })
      // Role member counts move with it.
      void qc.invalidateQueries({ queryKey: memberKeys.roles(t) })
    },
  })
}

export function useRemoveMember(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (membershipId: string) => membersApi.remove(t, membershipId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: memberKeys.all(t) })
      void qc.invalidateQueries({ queryKey: memberKeys.roles(t) })
    },
  })
}

export function useInviteMember(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; roleId: string }) => membersApi.invite(t, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: memberKeys.invitations(t) }),
  })
}

export function useRevokeInvitation(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => membersApi.revokeInvitation(t, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: memberKeys.invitations(t) }),
  })
}

export function useSaveRole(t: string, roleId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: RoleInput) => membersApi.saveRole(t, body, roleId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: memberKeys.roles(t) }),
  })
}

export function useDeleteRole(t: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (roleId: string) => membersApi.deleteRole(t, roleId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: memberKeys.roles(t) })
      void qc.invalidateQueries({ queryKey: memberKeys.all(t) })
    },
  })
}
