export type Member = {
  id: string
  joinedAt: string
  user: { id: string; email: string; displayName: string | null; lastLoginAt: string | null }
  role: { id: string; key: string; name: string }
  isYou: boolean
}

export type Invitation = {
  id: string
  email: string
  status: string
  expiresAt: string
  createdAt: string
  acceptedAt: string | null
  role: { id: string; key: string; name: string }
  invitedBy?: { email: string; displayName: string | null }
  /** Only present outside production, so a dev can accept without a mail server. */
  devAcceptUrl?: string
}

export type Role = {
  id: string
  key: string
  name: string
  description: string | null
  isSystem: boolean
  permissions: string[]
  memberCount: number
}

export type MemberFilters = { page?: number; pageSize?: number; q?: string; roleId?: string }
export type RoleInput = { name: string; description?: string | null; permissions: string[] }
