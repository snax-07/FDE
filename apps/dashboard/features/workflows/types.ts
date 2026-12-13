export type WorkflowStatus = "ACTIVE" | "DISABLED" | "ARCHIVED"

export type Workflow = {
  id: string
  name: string
  description: string | null
  status: WorkflowStatus
  version: number
  stepCount: number
  executionCount: number
  createdBy: { email: string; displayName: string | null } | null
  createdAt: string
  updatedAt: string
}

/** A step is either an agent call or a gate that waits for a person. */
export type WorkflowStep =
  | { key: string; type: "agent"; name?: string; agentId: string; prompt: string }
  | { key: string; type: "approval"; name?: string; title: string; description?: string; expiresInHours: number }

export type WorkflowDefinition = { steps: WorkflowStep[] }

export type WorkflowDetail = Workflow & { definition: WorkflowDefinition }

export type WorkflowInput = {
  name: string
  description?: string
  definition: WorkflowDefinition
}

export type WorkflowAction = "activate" | "disable" | "archive"
export type WorkflowFilters = { page?: number; pageSize?: number; q?: string; status?: WorkflowStatus }
