import type { FastifyInstance } from 'fastify'
import authRoutes from '../modules/auth/auth.routes'
import accountRoutes from '../modules/account/account.routes'
import tenantRoutes from '../modules/tenants/tenants.routes'
import { invitationRoutes, tenantMemberRoutes } from '../modules/members/members.routes'
import agentRoutes from '../modules/agents/agents.routes'
import runRoutes from '../modules/runs/runs.routes'
import conversationRoutes from '../modules/conversations/conversations.routes'
import providerRoutes from '../modules/providers/providers.routes'
import workflowRoutes from '../modules/workflows/workflows.routes'
import { connectorMachineRoutes, connectorManagementRoutes } from '../modules/connectors/connectors.routes'
import apiKeyRoutes from '../modules/api-keys/api-keys.routes'
import auditRoutes from '../modules/audit/audit.routes'
import jobRoutes from '../modules/jobs/jobs.routes'
import notificationRoutes from '../modules/notifications/notifications.routes'
import { healthRoutes, tenantSystemRoutes } from '../modules/system/system.routes'

export default async function registerRoutes(app: FastifyInstance) {
  await app.register(healthRoutes)
  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { prefix: '/auth' })
      await v1.register(accountRoutes, { prefix: '/account' })
      await v1.register(invitationRoutes, { prefix: '/invitations' })
      await v1.register(notificationRoutes, { prefix: '/notifications' })
      for (const plugin of [tenantRoutes, tenantMemberRoutes, agentRoutes, runRoutes, conversationRoutes, providerRoutes, workflowRoutes, connectorManagementRoutes, apiKeyRoutes, auditRoutes, jobRoutes, tenantSystemRoutes]) {
        await v1.register(plugin, { prefix: '/tenants' })
      }
      await v1.register(connectorMachineRoutes, { prefix: '/connector' })
    },
    { prefix: '/api/v1' },
  )
}
