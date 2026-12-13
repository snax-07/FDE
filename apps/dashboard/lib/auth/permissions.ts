/**
 * Mirrors the TenantPermission enum in apps/cloud/prisma/schema.prisma.
 * The dashboard uses these to hide controls the caller cannot use; the server
 * is still the only thing that enforces them.
 */
export const PERMISSIONS = [
  "TENANT_READ", "TENANT_UPDATE", "TENANT_DELETE",
  "TENANT_MEMBER_READ", "TENANT_MEMBER_INVITE", "TENANT_MEMBER_UPDATE", "TENANT_MEMBER_REMOVE",
  "TENANT_ROLE_MANAGE", "TENANT_SETTINGS_MANAGE",
  "AGENT_READ", "AGENT_CREATE", "AGENT_UPDATE", "AGENT_DELETE", "AGENT_PUBLISH",
  "CONNECTOR_READ", "CONNECTOR_CREATE", "CONNECTOR_UPDATE", "CONNECTOR_REVOKE",
  "INTEGRATION_READ", "INTEGRATION_CREATE", "INTEGRATION_UPDATE", "INTEGRATION_DELETE",
  "SECRET_METADATA_READ", "SECRET_VALUE_REVEAL", "SECRET_CREATE", "SECRET_UPDATE", "SECRET_ROTATE", "SECRET_DELETE",
  "TOOL_READ", "TOOL_CREATE", "TOOL_UPDATE", "TOOL_DELETE", "TOOL_EXECUTE", "TOOL_APPROVE",
  "CONVERSATION_READ_ALL", "CONVERSATION_DELETE",
  "WORKFLOW_READ", "WORKFLOW_CREATE", "WORKFLOW_UPDATE", "WORKFLOW_DELETE", "WORKFLOW_EXECUTE", "WORKFLOW_APPROVE",
  "KNOWLEDGE_READ", "KNOWLEDGE_CREATE", "KNOWLEDGE_UPDATE", "KNOWLEDGE_DELETE",
  "AUDIT_READ", "USAGE_READ",
  "API_KEY_READ", "API_KEY_CREATE", "API_KEY_REVOKE",
  "RUN_READ", "RUN_CREATE", "RUN_CANCEL",
  "PROVIDER_READ", "PROVIDER_MANAGE",
  "JOB_READ", "JOB_MANAGE",
] as const

export type Permission = (typeof PERMISSIONS)[number]

/**
 * Declared in the schema but not yet exposed by any route. The dashboard must
 * not offer them — see docs/api/permissions.md.
 */
export const UNIMPLEMENTED_PERMISSIONS: ReadonlySet<Permission> = new Set([
  "INTEGRATION_READ", "INTEGRATION_CREATE", "INTEGRATION_UPDATE", "INTEGRATION_DELETE",
  "TOOL_READ", "TOOL_CREATE", "TOOL_UPDATE", "TOOL_DELETE", "TOOL_EXECUTE", "TOOL_APPROVE",
  "KNOWLEDGE_READ", "KNOWLEDGE_CREATE", "KNOWLEDGE_UPDATE", "KNOWLEDGE_DELETE",
])

/** Permissions the API refuses to attach to an API key. */
export const NON_API_KEY_PERMISSIONS: ReadonlySet<Permission> = new Set([
  "TENANT_DELETE", "TENANT_ROLE_MANAGE", "TENANT_MEMBER_UPDATE", "TENANT_MEMBER_REMOVE",
  "API_KEY_CREATE", "API_KEY_REVOKE", "SECRET_VALUE_REVEAL",
])

export const GRANTABLE_PERMISSIONS = PERMISSIONS.filter((p) => !UNIMPLEMENTED_PERMISSIONS.has(p))
export const API_KEY_SCOPES = GRANTABLE_PERMISSIONS.filter((p) => !NON_API_KEY_PERMISSIONS.has(p))

export const PERMISSION_GROUPS: Array<{ label: string; prefixes: string[] }> = [
  { label: "Workspace", prefixes: ["TENANT_READ", "TENANT_UPDATE", "TENANT_DELETE", "TENANT_SETTINGS_MANAGE"] },
  { label: "People & roles", prefixes: ["TENANT_MEMBER_", "TENANT_ROLE_"] },
  { label: "Agents", prefixes: ["AGENT_"] },
  { label: "Runs", prefixes: ["RUN_"] },
  { label: "Workflows", prefixes: ["WORKFLOW_"] },
  { label: "Connectors", prefixes: ["CONNECTOR_"] },
  { label: "Providers & secrets", prefixes: ["PROVIDER_", "SECRET_"] },
  { label: "API keys", prefixes: ["API_KEY_"] },
  { label: "Chat", prefixes: ["CONVERSATION_"] },
  { label: "Operations", prefixes: ["AUDIT_", "USAGE_", "JOB_"] },
]

export function groupPermissions(list: readonly Permission[]) {
  const remaining = new Set(list)
  const groups = PERMISSION_GROUPS.map((group) => {
    const items = list.filter((p) => group.prefixes.some((prefix) => p === prefix || p.startsWith(prefix)))
    for (const item of items) remaining.delete(item)
    return { label: group.label, items }
  }).filter((g) => g.items.length > 0)
  if (remaining.size > 0) groups.push({ label: "Other", items: [...remaining] })
  return groups
}

/** "AGENT_PUBLISH" -> "Agent publish" */
export function permissionLabel(permission: string): string {
  const words = permission.toLowerCase().split("_")
  return words.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ")
}

export function can(permissions: ReadonlySet<string> | undefined, ...required: Permission[]): boolean {
  if (!permissions) return false
  return required.every((p) => permissions.has(p))
}

export function canAny(permissions: ReadonlySet<string> | undefined, ...required: Permission[]): boolean {
  if (!permissions) return false
  return required.some((p) => permissions.has(p))
}

/**
 * Permissions implied by a role key, used for an optimistic UI before the
 * server-confirmed set arrives. OWNER and ADMIN are defined as exclusions in
 * apps/cloud/src/domain/policies/permissions.ts, so mirror that shape.
 */
const READ_ONLY: Permission[] = [
  "TENANT_READ", "TENANT_MEMBER_READ", "AGENT_READ", "CONNECTOR_READ", "WORKFLOW_READ",
  "RUN_READ", "PROVIDER_READ", "SECRET_METADATA_READ", "API_KEY_READ", "JOB_READ", "USAGE_READ",
]
const MEMBER: Permission[] = [
  ...READ_ONLY,
  "AGENT_CREATE", "AGENT_UPDATE", "AGENT_PUBLISH",
  "RUN_CREATE", "RUN_CANCEL",
  "WORKFLOW_CREATE", "WORKFLOW_UPDATE", "WORKFLOW_EXECUTE",
]

export function permissionsForRoleKey(roleKey: string | undefined): Set<Permission> {
  switch (roleKey) {
    case "OWNER":
      return new Set(PERMISSIONS.filter((p) => p !== "SECRET_VALUE_REVEAL"))
    case "ADMIN":
      return new Set(PERMISSIONS.filter((p) => p !== "TENANT_DELETE" && p !== "SECRET_VALUE_REVEAL"))
    case "MEMBER":
      return new Set(MEMBER)
    case "READ_ONLY":
      return new Set(READ_ONLY)
    default:
      // A custom role: assume nothing until the server tells us.
      return new Set()
  }
}
