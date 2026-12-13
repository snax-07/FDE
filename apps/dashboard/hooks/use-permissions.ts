"use client"

import { useMemo } from "react"
import { useTenant } from "@/features/tenant"
import type { Permission } from "@/lib/auth/permissions"

/**
 * The caller's permissions in a tenant, as confirmed by the server. Hiding a
 * control the user cannot use is a courtesy; the API is what enforces it, so a
 * page must still handle a 403 coming back.
 */
export function usePermissions(tenantId: string) {
  const tenant = useTenant(tenantId)
  const set = useMemo(() => new Set(tenant.data?.permissions ?? []), [tenant.data?.permissions])
  return {
    tenant: tenant.data,
    query: tenant,
    /** True only once the server has answered — never optimistic. */
    ready: Boolean(tenant.data),
    can: (...required: Permission[]) => required.every((p) => set.has(p)),
    canAny: (...required: Permission[]) => required.some((p) => set.has(p)),
    all: set,
  }
}
