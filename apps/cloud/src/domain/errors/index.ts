/**
 * Application errors. Every error that reaches the HTTP layer is mapped to a
 * stable `{ error: { code, message, details?, requestId } }` envelope by the
 * central error handler. Unknown errors become a generic 500 without internals.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const badRequest = (message = 'Request is invalid', details?: unknown) =>
  new AppError(400, 'BAD_REQUEST', message, details)
export const validationError = (details: unknown) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details)
export const unauthorized = (message = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', message)
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new AppError(403, 'FORBIDDEN', message)
/** Use for anything the caller cannot see, including other tenants' resources. */
export const notFound = (resource = 'Resource') => new AppError(404, 'NOT_FOUND', `${resource} not found`)
export const conflict = (message: string, code = 'CONFLICT') => new AppError(409, code, message)
export const unprocessable = (message: string, code = 'UNPROCESSABLE') => new AppError(422, code, message)
export const tooManyRequests = (message = 'Too many requests', code = 'RATE_LIMITED') =>
  new AppError(429, code, message)
export const serviceUnavailable = (message = 'Service temporarily unavailable') =>
  new AppError(503, 'SERVICE_UNAVAILABLE', message)
