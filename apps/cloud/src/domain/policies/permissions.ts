import { TenantPermission } from '@prisma/client'

export type Permission = TenantPermission
export const ALL_PERMISSIONS = Object.values(TenantPermission) as Permission[]

/**
 * System roles seeded into every tenant. Their permission sets are the
 * authoritative defaults; custom roles may hold any subset.
 * OWNER is the only role that may delete the tenant or manage owners.
 */
export const SYSTEM_ROLE_KEYS = ['OWNER', 'ADMIN', 'MEMBER', 'READ_ONLY'] as const
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number]

const READ: Permission[] = [
  'TENANT_READ', 'TENANT_MEMBER_READ', 'AGENT_READ', 'CONNECTOR_READ', 'WORKFLOW_READ',
  'RUN_READ', 'PROVIDER_READ', 'SECRET_METADATA_READ', 'API_KEY_READ', 'JOB_READ', 'USAGE_READ',
]

const MEMBER: Permission[] = [
  ...READ,
  'AGENT_CREATE', 'AGENT_UPDATE', 'AGENT_PUBLISH',
  'RUN_CREATE', 'RUN_CANCEL',
  'WORKFLOW_CREATE', 'WORKFLOW_UPDATE', 'WORKFLOW_EXECUTE',
]

/** Everything except tenant deletion and secret value reveal. */
const ADMIN: Permission[] = ALL_PERMISSIONS.filter((p) => p !== 'TENANT_DELETE' && p !== 'SECRET_VALUE_REVEAL')

export const SYSTEM_ROLES: Record<SystemRoleKey, { name: string; description: string; permissions: Permission[] }> = {
  OWNER: { name: 'Owner', description: 'Full control, including deleting the tenant and managing owners.', permissions: ALL_PERMISSIONS.filter((p) => p !== 'SECRET_VALUE_REVEAL') },
  ADMIN: { name: 'Admin', description: 'Manages members, configuration, connectors, keys and providers.', permissions: ADMIN },
  MEMBER: { name: 'Member', description: 'Builds and runs agents and workflows.', permissions: MEMBER },
  READ_ONLY: { name: 'Read-only', description: 'Can view tenant resources but cannot change anything.', permissions: READ },
}

/** Permissions that are never grantable via API keys (interactive-only operations). */
export const NON_API_KEY_PERMISSIONS: Permission[] = [
  'TENANT_DELETE', 'TENANT_ROLE_MANAGE', 'TENANT_MEMBER_UPDATE', 'TENANT_MEMBER_REMOVE',
  'API_KEY_CREATE', 'API_KEY_REVOKE', 'SECRET_VALUE_REVEAL',
]

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as string[]).includes(value)
}
