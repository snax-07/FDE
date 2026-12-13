import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticateUser, requireUser } from '../../http/middleware/authentication'
import { requireTenant, tenantGuard } from '../../http/middleware/tenant-context'
import { paginationQuery, parse, tenantIdParams } from '../../http/validation'
import { requestMeta } from '../../http/request-meta'
import { forbidden } from '../../domain/errors'
import { authenticate } from '../../http/middleware/authentication'
import { tenantContext } from '../../http/middleware/tenant-context'
import * as svc from './members.service'

/** Routes under /api/v1/tenants/:tenantId */
export async function tenantMemberRoutes(app: FastifyInstance) {
  app.get('/:tenantId/members', { preHandler: tenantGuard('TENANT_MEMBER_READ') }, async (request) => {
    return svc.listMembers(requireTenant(request), parse(paginationQuery, request.query))
  })

  app.patch('/:tenantId/members/:id', { preHandler: tenantGuard('TENANT_MEMBER_UPDATE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    const { roleId } = parse(z.object({ roleId: z.string().uuid() }), request.body)
    return { data: await svc.changeMemberRole(requireTenant(request), id, roleId) }
  })

  // Removing someone else needs TENANT_MEMBER_REMOVE (checked in the service); leaving yourself does not.
  app.delete('/:tenantId/members/:id', { preHandler: [authenticate, tenantContext] }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.removeMember(requireTenant(request), id)
    return reply.status(204).send()
  })

  app.get('/:tenantId/invitations', { preHandler: tenantGuard('TENANT_MEMBER_READ') }, async (request) => {
    const { status } = parse(z.object({ status: z.enum(['PENDING', 'ALL']).default('ALL') }), request.query)
    return { data: await svc.listInvitations(requireTenant(request), status) }
  })

  app.post('/:tenantId/invitations', { preHandler: tenantGuard('TENANT_MEMBER_INVITE'), config: { rateLimit: { max: 30, timeWindow: '1 hour' } } }, async (request, reply) => {
    const ctx = requireTenant(request)
    if (ctx.actor.type !== 'user') throw forbidden('Invitations must be sent by a signed-in user')
    return reply.status(201).send({ data: await svc.createInvitation(ctx, parse(svc.createInvitationSchema, request.body)) })
  })

  app.delete('/:tenantId/invitations/:id', { preHandler: tenantGuard('TENANT_MEMBER_INVITE') }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.revokeInvitation(requireTenant(request), id)
    return reply.status(204).send()
  })

  app.get('/:tenantId/roles', { preHandler: tenantGuard('TENANT_MEMBER_READ') }, async (request) => {
    return { data: await svc.listRoles(requireTenant(request)) }
  })

  app.post('/:tenantId/roles', { preHandler: tenantGuard('TENANT_ROLE_MANAGE') }, async (request, reply) => {
    return reply.status(201).send({ data: await svc.createRole(requireTenant(request), parse(svc.roleInputSchema, request.body)) })
  })

  app.put('/:tenantId/roles/:id', { preHandler: tenantGuard('TENANT_ROLE_MANAGE') }, async (request) => {
    const { id } = parse(tenantIdParams, request.params)
    return { data: await svc.updateRole(requireTenant(request), id, parse(svc.roleInputSchema, request.body)) }
  })

  app.delete('/:tenantId/roles/:id', { preHandler: tenantGuard('TENANT_ROLE_MANAGE') }, async (request, reply) => {
    const { id } = parse(tenantIdParams, request.params)
    await svc.deleteRole(requireTenant(request), id)
    return reply.status(204).send()
  })
}

/** Routes under /api/v1/invitations (the invitee's side). */
export async function invitationRoutes(app: FastifyInstance) {
  const limited = { rateLimit: { max: 20, timeWindow: '1 minute' } }

  app.post('/preview', { config: limited }, async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(128) }), request.body)
    return { data: await svc.previewInvitation(token) }
  })

  app.post('/accept', { preHandler: authenticateUser, config: limited }, async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(128) }), request.body)
    return { data: await svc.acceptInvitationForUser(token, requireUser(request).userId, requestMeta(request)) }
  })

  app.get('/', { preHandler: authenticateUser }, async (request) => {
    return { data: await svc.myPendingInvitations(requireUser(request).userId) }
  })

  app.post('/:id/accept', { preHandler: authenticateUser, config: limited }, async (request) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params)
    return { data: await svc.acceptInvitationById(id, requireUser(request).userId, requestMeta(request)) }
  })

  app.post('/:id/decline', { preHandler: authenticateUser }, async (request, reply) => {
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params)
    await svc.declineInvitationById(id, requireUser(request).userId)
    return reply.status(204).send()
  })
}
