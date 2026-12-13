import type { TenantSummary } from "@/features/tenant/types"

export type Me = {
  user: {
    id: string
    email: string
    displayName: string | null
    platformRole: string
    emailVerified: boolean
    createdAt: string
    lastLoginAt: string | null
  }
  canCreateTenants: boolean
  tenantCreationPolicy: "open" | "restricted"
  memberships: Array<{ tenant: TenantSummary; role: { key: string; name: string }; joinedAt: string }>
  session: { id: string; via: "cookie" | "bearer" }
}

export type Session = {
  id: string
  ip: string | null
  userAgent: string | null
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string
  current: boolean
}

export type LoginAttempt = {
  id: string
  success: boolean
  reason: string
  ip: string | null
  userAgent: string | null
  createdAt: string
}

export type InvitationPreview = {
  tenant: { name: string }
  role: { name: string }
  email: string
  expiresAt: string
}

export type MyInvitation = {
  id: string
  tenant: { name: string }
  role: { name: string }
  invitedBy: { email: string; displayName: string | null } | null
  expiresAt: string
}
