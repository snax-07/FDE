/**
 * Client-side user identity, stored after a successful /auth/me response.
 * The session cookie (fo_session) is HttpOnly and managed by the API server —
 * we never read or write it here. This module only holds the public user data
 * and the CSRF token so the UI can render without an extra round trip.
 */

import { rememberCsrfToken, clearCsrfToken } from "@/lib/auth/csrf"

const IDENTITY_KEY = "fo_identity_v1"

export type UserRole = "OWNER" | "ADMIN" | "MEMBER" | "READ_ONLY"

export type TenantSummary = {
  id: string
  name: string
  slug: string
  status: string
}

export type RoleSummary = {
  key: string
  name: string
}

export type UserIdentity = {
  user: {
    id: string
    email: string
    displayName: string | null
    platformRole: string
  }
  /** First membership tenant, used as default workspace context. */
  defaultTenantId: string | null
  memberships: Array<{ tenant: TenantSummary; role: RoleSummary; joinedAt: string }>
}

export function getStoredIdentity(): UserIdentity | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.sessionStorage.getItem(IDENTITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && "user" in parsed) {
      return parsed as UserIdentity
    }
    return null
  } catch {
    return null
  }
}

export function storeIdentity(identity: UserIdentity, csrfToken?: string | null): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
    if (csrfToken != null) {
      rememberCsrfToken(csrfToken)
    }
  } catch {
    // sessionStorage quota error — not fatal
  }
}

export function clearStoredIdentity(): void {
  if (typeof window === "undefined") return
  window.sessionStorage.removeItem(IDENTITY_KEY)
  clearCsrfToken()
}

/** Convenience: role of the user in a given tenant (from stored memberships). */
export function roleInTenant(identity: UserIdentity | null, tenantId: string): string | null {
  if (!identity) return null
  const membership = identity.memberships.find((m) => m.tenant.id === tenantId)
  return membership?.role?.key ?? null
}
