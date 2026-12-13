import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../../src/infrastructure/database/client'
import { addMember, closeApp, createTenant, drainJobs, signup, startMockProvider } from '../helpers/harness'

let mock: Awaited<ReturnType<typeof startMockProvider>>
let owner: Awaited<ReturnType<typeof signup>>
let tenantId: string
let agentId: string
const T = (p = '') => `/api/v1/tenants/${tenantId}${p}`

beforeAll(async () => {
  mock = await startMockProvider()
  owner = await signup()
  tenantId = (await createTenant(owner.client)).id
  const p = (await owner.client.post(T('/providers'), { name: 'mock', type: 'OPENAI_COMPATIBLE', baseUrl: mock.url, defaultModel: 'mock-small' })).json().data
  agentId = (await owner.client.post(T('/agents'), { name: 'Step agent', config: { instructions: 'x', providerId: p.id, modelName: 'mock-small' } })).json().data.id
  await owner.client.post(T(`/agents/${agentId}/publish`), { version: 1 })
})
afterAll(async () => {
  await mock.close()
  await closeApp()
})

const definition = () => ({
  steps: [
    { key: 'draft', type: 'agent', agentId, prompt: 'Draft about {{input.prompt}}' },
    { key: 'review', type: 'approval', title: 'Approve the draft' },
    { key: 'final', type: 'agent', agentId, prompt: 'Polish: {{steps.draft.output}}' },
  ],
})

async function activeWorkflow() {
  const w = (await owner.client.post(T('/workflows'), { name: `Flow ${Math.random()}`, definition: definition() })).json().data
  expect((await owner.client.post(T(`/workflows/${w.id}/activate`))).statusCode).toBe(200)
  return w as { id: string }
}

describe('workflow engine', () => {
  it('runs agent steps, pauses for approval, and chains outputs into later steps', async () => {
    const w = await activeWorkflow()
    const ex = await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'edge security' }, idempotencyKey: 'wf-exec-key-0001' })
    expect(ex.statusCode).toBe(202)
    const id = ex.json().data.id
    expect((await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'edge security' }, idempotencyKey: 'wf-exec-key-0001' })).json().data.id).toBe(id)

    await drainJobs()
    let e = (await owner.client.get(T(`/workflow-executions/${id}`))).json().data
    expect(e.status).toBe('WAITING_FOR_APPROVAL')
    expect(e.steps.map((s: any) => s.status)).toEqual(['SUCCEEDED', 'WAITING_FOR_APPROVAL', 'PENDING'])
    expect(e.steps[0].output.text).toContain('Draft about edge security')

    const pending = (await owner.client.get(T('/approvals?status=PENDING'))).json().data
    const approval = pending.find((a: any) => a.workflowExecution.id === id)
    expect(approval.reason).toBe('Approve the draft')

    // Read-only users cannot approve.
    const ro = await addMember(owner.client, tenantId, 'READ_ONLY')
    expect((await ro.client.post(T(`/approvals/${approval.id}/decision`), { decision: 'APPROVED' })).statusCode).toBe(403)

    expect((await owner.client.post(T(`/approvals/${approval.id}/decision`), { decision: 'APPROVED', note: 'ship it' })).statusCode).toBe(200)
    expect((await owner.client.post(T(`/approvals/${approval.id}/decision`), { decision: 'REJECTED' })).statusCode).toBe(409)
    await drainJobs()
    e = (await owner.client.get(T(`/workflow-executions/${id}`))).json().data
    expect(e.status).toBe('SUCCEEDED')
    expect(e.steps.every((s: any) => s.status === 'SUCCEEDED')).toBe(true)
    expect(e.output.text).toContain('Polish: ECHO: Draft about edge security')
    expect(await prisma.agentRun.count({ where: { workflowExecutionId: id } })).toBe(2)
  })

  it('rejection fails the execution and stops later steps', async () => {
    const w = await activeWorkflow()
    const id = (await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'x' } })).json().data.id
    await drainJobs()
    const approval = (await owner.client.get(T('/approvals?status=PENDING'))).json().data.find((a: any) => a.workflowExecution.id === id)
    await owner.client.post(T(`/approvals/${approval.id}/decision`), { decision: 'REJECTED', note: 'not good enough' })
    await drainJobs()
    const e = (await owner.client.get(T(`/workflow-executions/${id}`))).json().data
    expect(e.status).toBe('FAILED')
    expect(e.error).toMatch(/rejected: not good enough/)
    expect(e.steps[2].status).toBe('PENDING')
  })

  it('cancellation stops a waiting execution', async () => {
    const w = await activeWorkflow()
    const id = (await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'x' } })).json().data.id
    await drainJobs()
    const e = (await owner.client.post(T(`/workflow-executions/${id}/cancel`))).json().data
    expect(e.status).toBe('CANCELLED')
    expect((await prisma.approvalRequest.findFirstOrThrow({ where: { workflowExecutionId: id } })).status).toBe('CANCELLED')
  })

  it('validates definitions and only executes active workflows', async () => {
    expect((await owner.client.post(T('/workflows'), { name: 'bad', definition: { steps: [] } })).statusCode).toBe(400)
    expect((await owner.client.post(T('/workflows'), { name: 'bad2', definition: { steps: [{ key: 'a', type: 'agent', agentId: '00000000-0000-4000-8000-000000000000', prompt: 'x' }] } })).json().error.code).toBe('UNKNOWN_AGENT')
    const w = (await owner.client.post(T('/workflows'), { name: 'draft one', definition: definition() })).json().data
    expect((await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'x' } })).json().error.code).toBe('WORKFLOW_NOT_ACTIVE')
    const upd = await owner.client.patch(T(`/workflows/${w.id}`), { definition: { steps: [definition().steps[0]] } })
    expect(upd.json().data.version).toBe(2)
  })

  it('agent failure inside a workflow fails the execution', async () => {
    const w = await activeWorkflow()
    mock.setMode('unauthorized')
    const id = (await owner.client.post(T(`/workflows/${w.id}/executions`), { input: { prompt: 'x' } })).json().data.id
    await drainJobs()
    mock.setMode('ok')
    const e = (await owner.client.get(T(`/workflow-executions/${id}`))).json().data
    expect(e.status).toBe('FAILED')
    expect(e.steps[0].status).toBe('FAILED')
    await prisma.modelProvider.updateMany({ where: { tenantId }, data: { consecutiveFailures: 0, circuitOpenUntil: null } })
  })
})
