import { registerJobHandler } from '../infrastructure/queue/queue-registry'
import { Worker, type MaintenanceTask } from '../infrastructure/queue/worker'
import { executeAgentRun } from '../modules/runs/runs.executor'
import { advanceWorkflow, expireApprovals } from '../modules/workflows/workflows.service'
import { connectorMaintenance } from '../modules/connectors/connectors.service'
import { registerEventConsumers } from '../events/consumers'
import { prisma } from '../infrastructure/database/client'

let registered = false

export function registerHandlers() {
  if (registered) return
  registered = true
  registerJobHandler('agent_run.execute', executeAgentRun)
  registerJobHandler('workflow.advance', advanceWorkflow)
  registerEventConsumers()
}

export const maintenanceTasks: MaintenanceTask[] = [
  { name: 'connectors', everyMs: 15_000, run: connectorMaintenance },
  { name: 'approvals', everyMs: 60_000, run: expireApprovals },
  {
    name: 'expire-invitations',
    everyMs: 10 * 60_000,
    run: async () => {
      await prisma.tenantInvitation.updateMany({ where: { status: 'PENDING', expiresAt: { lt: new Date() } }, data: { status: 'EXPIRED' } })
    },
  },
  {
    name: 'prune-security-tables',
    everyMs: 60 * 60_000,
    run: async () => {
      const cutoff = new Date(Date.now() - 90 * 86_400_000)
      await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: cutoff } } })
      await prisma.session.deleteMany({ where: { expiresAt: { lt: cutoff } } })
      await prisma.workerHeartbeat.deleteMany({ where: { lastBeatAt: { lt: new Date(Date.now() - 86_400_000) } } })
    },
  },
]

export function createWorker() {
  registerHandlers()
  return new Worker(maintenanceTasks)
}
