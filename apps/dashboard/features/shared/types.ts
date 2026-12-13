/** Shapes every feature module shares. */

export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number }
export type Paged<T> = { data: T[]; meta: PageMeta }

/** Query-string values a list endpoint accepts. Undefined entries are dropped. */
export type Filters = Record<string, string | number | boolean | undefined | null>

export type ExecutionTarget = "CLOUD" | "EDGE"

/** Every tenant-scoped path is built from this, so the prefix lives in one place. */
export const tenantPath = (tenantId: string) => `/tenants/${tenantId}` as const

/** Root of a tenant's cache. Invalidate this to drop everything for a workspace. */
export const tenantScope = (tenantId: string) => ["tenant", tenantId] as const
