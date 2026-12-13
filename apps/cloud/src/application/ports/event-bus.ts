/** Domain events published after a successful state change (post-commit). */
export type DomainEvent =
  | { type: 'invitation.created'; tenantId: string; tenantName: string; email: string; roleName: string }
  | { type: 'membership.role_changed'; tenantId: string; tenantName: string; userId: string; roleName: string }
  | { type: 'membership.removed'; tenantId: string; tenantName: string; userId: string }
  | { type: 'agent_run.finished'; tenantId: string; runId: string; agentName: string; status: string; initiatedById: string }
  | { type: 'workflow_execution.finished'; tenantId: string; executionId: string; workflowName: string; status: string; triggeredById: string | null }

export type EventHandler = (event: DomainEvent) => Promise<void>
