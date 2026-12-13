import { prisma } from '../../infrastructure/database/client'
import { subscribe } from '../publishers'

/**
 * Notifications go only to the user the event is about (no fan-out to
 * administrators, per project decision).
 */
export function registerEventConsumers() {
  subscribe(async (e) => {
    switch (e.type) {
      case 'invitation.created': {
        const user = await prisma.user.findUnique({ where: { emailNormalized: e.email }, select: { id: true } })
        if (!user) return
        await prisma.notification.create({
          data: { userId: user.id, type: e.type, title: `You were invited to ${e.tenantName}`, body: `Role: ${e.roleName}. Open Invitations to accept.`, link: '/tenants' },
        })
        return
      }
      case 'membership.role_changed':
        await prisma.notification.create({
          data: { userId: e.userId, tenantId: e.tenantId, type: e.type, title: `Your role in ${e.tenantName} changed`, body: `New role: ${e.roleName}`, link: `/t/${e.tenantId}` },
        })
        return
      case 'membership.removed':
        await prisma.notification.create({
          data: { userId: e.userId, type: e.type, title: `You were removed from ${e.tenantName}`, link: '/tenants' },
        })
        return
      case 'agent_run.finished':
        await prisma.notification.create({
          data: { userId: e.initiatedById, tenantId: e.tenantId, type: e.type, title: `Run of ${e.agentName} ${e.status.toLowerCase().replace(/_/g, ' ')}`, link: `/t/${e.tenantId}/runs/${e.runId}` },
        })
        return
      case 'workflow_execution.finished':
        if (!e.triggeredById) return
        await prisma.notification.create({
          data: { userId: e.triggeredById, tenantId: e.tenantId, type: e.type, title: `Workflow ${e.workflowName} ${e.status.toLowerCase().replace(/_/g, ' ')}`, link: `/t/${e.tenantId}/workflows/executions/${e.executionId}` },
        })
        return
    }
  })
}
