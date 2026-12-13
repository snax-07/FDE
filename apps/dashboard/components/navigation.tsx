"use client"

import type { Permission } from "@/lib/auth/permissions"
import type { IconName } from "@/components/ui/icons"

export type NavItem = { href: string; label: string; icon: IconName; needs?: Permission[]; hint?: string }
export type NavGroup = { label: string; items: NavItem[] }

/**
 * The whole information architecture in one place: the sidebar, the command
 * palette and the breadcrumbs all read this, so a route can never appear in one
 * and be missing from another.
 */
export function navigation(tenantId: string): NavGroup[] {
  const at = (p: string) => `/t/${tenantId}${p}`
  return [
    {
      label: "Operate",
      items: [
        { href: at(""), label: "Overview", icon: "overview", hint: "Workspace health at a glance" },
        { href: at("/chat"), label: "Chat", icon: "chat", hint: "Talk to a published agent" },
        { href: at("/agents"), label: "Agents", icon: "agent", needs: ["AGENT_READ"], hint: "Instructions, model and policy" },
        { href: at("/runs"), label: "Runs", icon: "runs", needs: ["RUN_READ"], hint: "Every execution and its logs" },
      ],
    },
    {
      label: "Orchestrate",
      items: [
        { href: at("/workflows"), label: "Workflows", icon: "workflow", needs: ["WORKFLOW_READ"], hint: "Chain agents with approval gates" },
        { href: at("/approvals"), label: "Approvals", icon: "approval", needs: ["WORKFLOW_READ"], hint: "Decisions waiting on a person" },
      ],
    },
    {
      label: "Infrastructure",
      items: [
        { href: at("/connectors"), label: "Connectors", icon: "connector", needs: ["CONNECTOR_READ"], hint: "Edge runners on your hardware" },
        { href: at("/providers"), label: "Model providers", icon: "provider", needs: ["PROVIDER_READ"], hint: "Credentials and connectivity" },
        { href: at("/jobs"), label: "Job queue", icon: "jobs", needs: ["JOB_READ"], hint: "Queued, retrying and dead jobs" },
      ],
    },
    {
      label: "Governance",
      items: [
        { href: at("/members"), label: "People & roles", icon: "members", needs: ["TENANT_MEMBER_READ"], hint: "Membership, roles, invitations" },
        { href: at("/api-keys"), label: "API keys", icon: "key", needs: ["API_KEY_READ"], hint: "Programmatic access" },
        { href: at("/audit"), label: "Audit log", icon: "audit", needs: ["AUDIT_READ"], hint: "Hash-chained record of changes" },
        { href: at("/settings"), label: "Settings", icon: "settings", needs: ["TENANT_READ"], hint: "Limits, retention, danger zone" },
      ],
    },
  ]
}

/** Longest-prefix match, so a detail route still lights up its section. */
export function activeHref(pathname: string, tenantId: string): string | null {
  const root = `/t/${tenantId}`
  let best: string | null = null
  for (const group of navigation(tenantId)) {
    for (const item of group.items) {
      if (item.href === root ? pathname === root : pathname.startsWith(item.href)) {
        if (!best || item.href.length > best.length) best = item.href
      }
    }
  }
  // Routes that have no sidebar entry of their own still belong to a section.
  if (!best && pathname.startsWith(`${root}/executions`)) return `${root}/workflows`
  return best
}
