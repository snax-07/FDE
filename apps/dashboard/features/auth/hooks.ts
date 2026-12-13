"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { tenantKeys } from "@/features/tenant/keys"
import { authApi } from "./api"
import { authKeys } from "./keys"

export function useMe(enabled = true) {
  return useQuery({
    queryKey: authKeys.me(),
    queryFn: () => authApi.me(),
    enabled,
    // A 401 here means "not signed in", which is an answer, not a failure.
    retry: false,
    staleTime: 60_000,
  })
}

export function useSessions() {
  return useQuery({ queryKey: authKeys.sessions(), queryFn: () => authApi.sessions() })
}

export function useLoginHistory() {
  return useQuery({ queryKey: authKeys.loginHistory(), queryFn: () => authApi.loginHistory() })
}

export function useRevokeSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => authApi.revokeSession(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: authKeys.sessions() }),
  })
}

export function useRevokeOtherSessions() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => authApi.revokeOtherSessions(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: authKeys.sessions() }),
  })
}

export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (displayName: string) => authApi.updateProfile(displayName),
    onSuccess: () => void qc.invalidateQueries({ queryKey: authKeys.me() }),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => authApi.changePassword(body),
  })
}

export function usePreviewInvitation(token: string | null) {
  return useQuery({
    queryKey: authKeys.invitationPreview(token),
    enabled: Boolean(token),
    retry: false,
    queryFn: () => authApi.previewInvitation(token as string),
  })
}

export function useAcceptInvitationByToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (token: string) => authApi.acceptInvitationByToken(token),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: authKeys.me() })
      void qc.invalidateQueries({ queryKey: tenantKeys.list() })
    },
  })
}

export function useMyInvitations() {
  return useQuery({ queryKey: authKeys.myInvitations(), queryFn: () => authApi.myInvitations() })
}

export function useDecideMyInvitation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "accept" | "decline" }) =>
      authApi.decideInvitation(id, decision),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: authKeys.myInvitations() })
      void qc.invalidateQueries({ queryKey: tenantKeys.list() })
      void qc.invalidateQueries({ queryKey: authKeys.me() })
    },
  })
}
