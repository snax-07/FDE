import type { FastifyReply, FastifyRequest } from 'fastify'
import ENV from '../config/env'
import getDeviceInfo from '../shared/utils/deviceInfo'
import { CSRF_COOKIE, SESSION_COOKIE } from '../shared/constants'
import type { RequestMeta } from '../modules/auth/auth.service'

export function requestMeta(request: FastifyRequest): RequestMeta {
  return { ip: request.ip, userAgent: request.headers['user-agent'], requestId: String(request.id), device: getDeviceInfo(request) }
}

export function setSessionCookies(reply: FastifyReply, token: string, csrfToken: string, expiresAt: Date) {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
  reply.setCookie(SESSION_COOKIE, token, { httpOnly: true, secure: ENV.COOKIE_SECURE, sameSite: 'lax', path: '/', maxAge })
  // Readable by the dashboard's JS so it can echo it in X-CSRF-Token.
  reply.setCookie(CSRF_COOKIE, csrfToken, { httpOnly: false, secure: ENV.COOKIE_SECURE, sameSite: 'strict', path: '/', maxAge })
}

export function clearSessionCookies(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: '/' })
  reply.clearCookie(CSRF_COOKIE, { path: '/' })
}
