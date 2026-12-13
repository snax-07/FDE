import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type { Invitation, Member, MemberFilters, Role, RoleInput } from "./types"

export const membersApi = {
  list: (t: string, filters: MemberFilters = {}): Promise<Paged<Member>> =>
    apiList<Member>(`${tenantPath(t)}/members`, { query: filters }),

  changeRole: (t: string, membershipId: string, roleId: string): Promise<Member> =>
    api<Member>(`${tenantPath(t)}/members/${membershipId}`, { method: "PATCH", body: { roleId } }),

  remove: (t: string, membershipId: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/members/${membershipId}`, { method: "DELETE" }),

  roles: (t: string): Promise<Role[]> => api<Role[]>(`${tenantPath(t)}/roles`),

  saveRole: (t: string, body: RoleInput, roleId?: string): Promise<Role> =>
    roleId
      ? api<Role>(`${tenantPath(t)}/roles/${roleId}`, { method: "PATCH", body })
      : api<Role>(`${tenantPath(t)}/roles`, { method: "POST", body }),

  deleteRole: (t: string, roleId: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/roles/${roleId}`, { method: "DELETE" }),

  invitations: (t: string): Promise<Invitation[]> => api<Invitation[]>(`${tenantPath(t)}/invitations`),

  invite: (t: string, body: { email: string; roleId: string }): Promise<Invitation> =>
    api<Invitation>(`${tenantPath(t)}/invitations`, { method: "POST", body }),

  revokeInvitation: (t: string, id: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/invitations/${id}`, { method: "DELETE" }),
}
