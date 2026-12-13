/**
 * Tenant service — wrappers around /tenants/* endpoints.
 * Uses cookie-based auth through the api() client.
 */
import { api, apiList } from "@/lib/api/client"
import type { Tenant, TenantOverview, TenantSettings } from "@/lib/api/types"

export { TENANT_INDUSTRIES } from "@/lib/api/types"
export type { Tenant, TenantOverview, TenantSettings }

export const TENANT_INDUSTRIES = ["ecommerce", "saas", "logistics", "fintech", "healthcare", "other"] as const
export type TenantIndustry = (typeof TENANT_INDUSTRIES)[number]

export type CreateTenantInput = {
  name: string
  slug?: string
  description?: string | null
  industry?: string | null
  isActive?: boolean
}

export type UpdateTenantInput = {
  name?: string
  slug?: string
  description?: string | null
  industry?: string | null
  isActive?: boolean
}

export type ListTenantsOptions = {
  page?: number
  pageSize?: number
  search?: string
  status?: string
}

export async function listTenants(opts: ListTenantsOptions = {}) {
  return apiList<Tenant>("/tenants", {
    query: {
      page: opts.page,
      pageSize: opts.pageSize,
      search: opts.search,
      status: opts.status,
    },
  })
}

export async function getTenant(id: string): Promise<Tenant> {
  return api<Tenant>(`/tenants/${encodeURIComponent(id)}`)
}

export async function createTenant(input: CreateTenantInput): Promise<Tenant> {
  return api<Tenant>("/tenants", { method: "POST", body: input })
}

export async function updateTenant(id: string, input: UpdateTenantInput): Promise<Tenant> {
  return api<Tenant>(`/tenants/${encodeURIComponent(id)}`, { method: "PATCH", body: input })
}

export async function deleteTenant(id: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(id)}`, { method: "DELETE" })
}

export async function getTenantOverview(id: string): Promise<TenantOverview> {
  return api<TenantOverview>(`/tenants/${encodeURIComponent(id)}/overview`)
}

export async function getTenantSettings(id: string): Promise<TenantSettings> {
  return api<TenantSettings>(`/tenants/${encodeURIComponent(id)}/settings`)
}

export async function updateTenantSettings(id: string, settings: Partial<TenantSettings>): Promise<TenantSettings> {
  return api<TenantSettings>(`/tenants/${encodeURIComponent(id)}/settings`, {
    method: "PATCH",
    body: settings,
  })
}

// --- member / role management ---

export type ListMembersOptions = { page?: number; pageSize?: number; role?: string }

export async function listMembers(tenantId: string, opts: ListMembersOptions = {}) {
  return apiList<import("@/lib/api/types").Member>(`/tenants/${encodeURIComponent(tenantId)}/members`, { query: opts })
}

export async function listRoles(tenantId: string) {
  return apiList<import("@/lib/api/types").Role>(`/tenants/${encodeURIComponent(tenantId)}/roles`)
}

export async function updateMemberRole(tenantId: string, userId: string, roleKey: string) {
  return api(`/tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: { roleKey },
  })
}

export async function removeMember(tenantId: string, userId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" })
}

export async function listInvitations(tenantId: string) {
  return apiList<import("@/lib/api/types").Invitation>(`/tenants/${encodeURIComponent(tenantId)}/invitations`)
}

export async function sendInvitation(tenantId: string, email: string, roleKey: string) {
  return api<import("@/lib/api/types").Invitation>(`/tenants/${encodeURIComponent(tenantId)}/invitations`, {
    method: "POST",
    body: { email, roleKey },
  })
}

export async function revokeInvitation(tenantId: string, invitationId: string): Promise<void> {
  await api(`/tenants/${encodeURIComponent(tenantId)}/invitations/${encodeURIComponent(invitationId)}`, { method: "DELETE" })
}

// Backwards compat shim used by existing UI components
export const listSavedTenants = async (): Promise<Tenant[]> => {
  const result = await listTenants()
  return result.data
}

export const tenantService = {
  getById: getTenant,
  list: listTenants,
  create: createTenant,
  update: updateTenant,
  delete: deleteTenant,
  overview: getTenantOverview,
  settings: getTenantSettings,
}

export const overview = async () => {
  // Returns overview for all tenants (admin endpoint) — used by old hook
  const result = await listTenants()
  return { data: { tenantCount: result.meta.total } }
}
