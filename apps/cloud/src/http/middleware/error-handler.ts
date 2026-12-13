import type { FastifyError, FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import { AppError } from '../../domain/errors'
import { metrics } from '../../infrastructure/observability/metrics'

type ErrorBody = { error: { code: string; message: string; details?: unknown; requestId: string } }

/**
 * Central error mapping. Internal details (stack traces, SQL, Prisma meta) are
 * logged server-side with the request id and never returned to the client.
 */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    const requestId = String(request.id)
    let status = 500
    let body: ErrorBody['error'] = { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', requestId }

    if (error instanceof AppError) {
      status = error.statusCode
      body = { code: error.code, message: error.message, details: error.details, requestId }
    } else if (error instanceof ZodError) {
      status = 400
      body = { code: 'VALIDATION_ERROR', message: 'Request validation failed', requestId, details: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }
    } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        status = 409
        body = { code: 'CONFLICT', message: 'A resource with these unique values already exists', requestId }
      } else if (error.code === 'P2025') {
        status = 404
        body = { code: 'NOT_FOUND', message: 'Resource not found', requestId }
      } else if (error.code === 'P2003') {
        status = 409
        body = { code: 'CONFLICT', message: 'The operation conflicts with related resources', requestId }
      }
    } else if ('statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) {
      status = error.statusCode
      const code = (error as FastifyError).code
      if (status === 429) body = { code: 'RATE_LIMITED', message: 'Too many requests, slow down', requestId }
      else if (status === 413 || code === 'FST_ERR_CTP_BODY_TOO_LARGE') body = { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large', requestId }
      else if (code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') body = { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported content type', requestId }
      else if (code?.startsWith('FST_ERR_CTP') || code === 'FST_ERR_VALIDATION') body = { code: 'BAD_REQUEST', message: 'Malformed request', requestId }
      else body = { code: 'BAD_REQUEST', message: 'Request could not be processed', requestId }
    }

    if (status >= 500) {
      request.log.error({ err: error }, 'request failed')
      metrics.inc('http_errors_total', { kind: 'server' })
    } else {
      request.log.info({ code: body.code, status }, 'request rejected')
    }
    if (status === 429 && 'headers' in error && error.headers) reply.headers(error.headers as Record<string, string>)
    return reply.status(status).send({ error: body } satisfies ErrorBody)
  })

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId: String(request.id) } }),
  )
}
