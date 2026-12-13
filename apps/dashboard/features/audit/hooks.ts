"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { auditApi } from "./api"
import { auditKeys } from "./keys"
import type { AuditFilters } from "./types"

export function useAuditLog(t: string, filters: AuditFilters = {}) {
  return useQuery({ queryKey: auditKeys.list(t, filters), queryFn: () => auditApi.list(t, filters) })
}

export function useVerifyAuditChain(t: string) {
  return useMutation({ mutationFn: () => auditApi.verify(t) })
}
