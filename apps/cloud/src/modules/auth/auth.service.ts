import bcrypt from 'bcrypt'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { generateToken, sha256 } from '../../infrastructure/crypto/tokens'
import { AppError, badRequest, tooManyRequests, unauthorized } from '../../domain/errors'
import { metrics } from '../../infrastructure/observability/metrics'
import { sendMailSafely } from '../../infrastructure/email/mailer'
import {
  accountLockedTemplate,
  newLoginTemplate,
  passwordChangedTemplate,
  passwordResetTemplate,
  registrationAttemptTemplate,
  verifyEmailTemplate,
} from '../../infrastructure/email/templates'
import { audit } from '../audit/audit.service'
import logger from '../../config/logger'
import { assertPasswordStrength } from './password-policy'
import { acceptInvitationForUser, findValidInvitation } from '../members/members.service'
import { seedSystemRoles, slugify } from '../tenants/tenants.service'
import type { LoginInput, RegisterInput } from '../../http/schemas/v1/auth.schema'

export const BCRYPT_ROUNDS = ENV.NODE_ENV === 'test' ? 4 : 12
const RESET_TTL_MS = 60 * 60 * 1000
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000
const IP_FAILURE_WINDOW_MS = 15 * 60 * 1000
const IP_FAILURE_LIMIT = 30

/** Hash compared against when the account does not exist, so timing is uniform. */
const DUMMY_HASH = bcrypt.hashSync('forgeops-dummy-password-for-timing', BCRYPT_ROUNDS)

export type RequestMeta = { ip: string; userAgent?: string; requestId: string; device?: { ip: string; device: string; browser: string; os: string } }

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

async function issueVerification(userId: string, email: string, displayName: string | null) {
  const token = generateToken()
  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.emailVerificationToken.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + VERIFY_TTL_MS) } }),
  ])
  const url = new URL('/verify-email', ENV.APP_URL)
  url.searchParams.set('token', token)
  await sendMailSafely(verifyEmailTemplate(email, displayName, url.toString()))
}

/**
 * Registration never reveals whether an email is already registered: both
 * paths return the same result. Existing owners get a heads-up email instead.
 */
export async function register(input: RegisterInput, meta: RequestMeta): Promise<{ status: 'accepted' }> {
  const emailNormalized = normalizeEmail(input.email)
  assertPasswordStrength(input.password, emailNormalized)
  const existing = await prisma.user.findUnique({ where: { emailNormalized }, select: { id: true } })
  if (existing) {
    await bcrypt.hash(input.password, BCRYPT_ROUNDS) // keep timing similar
    await sendMailSafely(registrationAttemptTemplate(emailNormalized, ENV.APP_URL))
    await audit({ action: 'auth.register.duplicate', outcome: 'FAILURE', actorType: 'anonymous', ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId })
    return { status: 'accepted' }
  }

  const invitation = input.invitationToken ? await findValidInvitation(input.invitationToken) : null
  const invitationMatches = invitation && invitation.emailNormalized === emailNormalized
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS)

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: emailNormalized,
        emailNormalized,
        passwordHash,
        displayName: input.displayName,
        platformRole: 'USER', // never client-selectable
        // Accepting an emailed invitation proves control of the address.
        emailVerifiedAt: invitationMatches ? new Date() : null,
        passwordChangedAt: new Date(),
      },
    })
    await audit({ action: 'auth.register.succeeded', actorId: created.id, actorType: 'user', ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId, entityType: 'User', entityId: created.id }, tx)
    return created
  })

  if (invitationMatches && input.invitationToken) {
    await acceptInvitationForUser(input.invitationToken, user.id, meta)
  } else {
    // Without an invitation the account has nowhere to work: give it the
    // workspace it signed up with. The name was being collected and dropped,
    // which left new users with a valid login and no tenant, so no agents.
    if (input.tenantName) await createFirstTenant(user.id, input.tenantName, input.industry, meta)
    await issueVerification(user.id, emailNormalized, input.displayName ?? null)
  }
  return { status: 'accepted' }
}

/**
 * First workspace for a brand-new account. Deliberately separate from
 * tenants.createTenant(): that one refuses an unverified user when email
 * verification is required, which would be every account at this point.
 * The tenant-creation *policy* is still honoured — under "restricted" the user
 * must be invited instead.
 */
async function createFirstTenant(userId: string, name: string, industry: string | undefined, meta: RequestMeta) {
  if (ENV.TENANT_CREATION_POLICY === 'restricted') return
  const base = slugify(name) || 'workspace'
  try {
    await prisma.$transaction(async (tx) => {
      let slug = base
      for (let i = 2; await tx.tenant.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`.slice(0, 48)
      const tenant = await tx.tenant.create({ data: { name, slug, industry, createdById: userId } })
      const roles = await seedSystemRoles(tx, tenant.id)
      await tx.tenantMembership.create({ data: { tenantId: tenant.id, userId, roleId: roles.OWNER } })
      await audit({ tenantId: tenant.id, action: 'tenant.created', actorId: userId, entityType: 'Tenant', entityId: tenant.id, metadata: { name, slug, viaRegistration: true }, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId }, tx)
    })
  } catch (err) {
    // Signing up must still succeed: the user can create a workspace by hand.
    logger.error({ err, userId }, 'could not create the initial tenant for a new account')
  }
}

export async function verifyEmail(token: string, meta: RequestMeta) {
  const row = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: sha256(token) } })
  if (!row || row.usedAt || row.expiresAt <= new Date()) throw badRequest('Verification link is invalid or expired')
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.emailVerificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })
    if (consumed.count !== 1) throw badRequest('Verification link is invalid or expired')
    await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } })
    await audit({ action: 'auth.email.verified', actorId: row.userId, ip: meta.ip, requestId: meta.requestId, entityType: 'User', entityId: row.userId }, tx)
  })
}

export async function resendVerification(email: string) {
  const user = await prisma.user.findUnique({ where: { emailNormalized: normalizeEmail(email) } })
  if (user && user.isActive && !user.emailVerifiedAt) await issueVerification(user.id, user.email, user.displayName)
}

export type IssuedSession = { sessionId: string; token: string; csrfToken: string; expiresAt: Date }

export async function createSession(userId: string, meta: RequestMeta): Promise<IssuedSession> {
  const token = generateToken()
  const csrfToken = generateToken()
  const now = Date.now()
  const expiresAt = new Date(now + ENV.SESSION_TTL_HOURS * 3_600_000)
  const idle = new Date(Math.min(expiresAt.getTime(), now + ENV.SESSION_IDLE_TTL_HOURS * 3_600_000))
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      csrfTokenHash: sha256(csrfToken),
      expiresAt,
      idleExpiresAt: idle,
      lastUsedAt: new Date(now),
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300),
    },
    select: { id: true },
  })
  return { sessionId: session.id, token, csrfToken, expiresAt }
}

async function recordAttempt(emailNormalized: string, userId: string | null, success: boolean, reason: string, meta: RequestMeta) {
  await prisma.loginAttempt.create({
    data: { emailNormalized, userId, success, reason, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) },
  })
  metrics.inc('auth_events_total', { outcome: success ? 'login_success' : `login_${reason}` })
}

const INVALID = () => unauthorized('Invalid email or password')

export async function login(input: LoginInput, meta: RequestMeta) {
  const emailNormalized = normalizeEmail(input.email)

  // Credential stuffing guard: many failures from one IP across accounts.
  const ipFailures = await prisma.loginAttempt.count({
    where: { ip: meta.ip, success: false, createdAt: { gt: new Date(Date.now() - IP_FAILURE_WINDOW_MS) } },
  })
  if (ipFailures >= IP_FAILURE_LIMIT) {
    await recordAttempt(emailNormalized, null, false, 'ip_throttled', meta)
    throw tooManyRequests('Too many failed sign-in attempts from this network. Try again later.', 'LOGIN_THROTTLED')
  }

  const user = await prisma.user.findUnique({ where: { emailNormalized } })
  const passwordOk = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH)

  if (!user || !user.isActive) {
    await recordAttempt(emailNormalized, user?.id ?? null, false, user ? 'inactive' : 'unknown_user', meta)
    throw INVALID()
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordAttempt(emailNormalized, user.id, false, 'locked', meta)
    throw INVALID() // identical response: lock state is not disclosed
  }
  if (!passwordOk) {
    const failures = user.failedLoginCount + 1
    const lock = failures >= ENV.LOGIN_MAX_FAILURES
    await prisma.user.update({
      where: { id: user.id },
      data: lock
        ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + ENV.LOGIN_LOCKOUT_MINUTES * 60_000) }
        : { failedLoginCount: failures },
    })
    await recordAttempt(emailNormalized, user.id, false, 'bad_password', meta)
    if (lock) {
      await audit({ action: 'auth.account.locked', outcome: 'FAILURE', actorId: user.id, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId, entityType: 'User', entityId: user.id })
      await sendMailSafely(accountLockedTemplate(user.email, ENV.LOGIN_LOCKOUT_MINUTES, ENV.APP_URL))
    } else {
      await audit({ action: 'auth.login.failed', outcome: 'FAILURE', actorId: user.id, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId })
    }
    throw INVALID()
  }
  if (ENV.REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) {
    await recordAttempt(emailNormalized, user.id, false, 'unverified', meta)
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before signing in')
  }

  const seenBefore = await prisma.session.findFirst({
    where: { userId: user.id, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300), createdAt: { gt: new Date(Date.now() - 30 * 86_400_000) } },
    select: { id: true },
  })
  const session = await createSession(user.id, meta)
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null } })
  await recordAttempt(emailNormalized, user.id, true, 'ok', meta)
  await audit({ action: 'auth.login.succeeded', actorId: user.id, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId, entityType: 'Session', entityId: session.sessionId })
  if (!seenBefore && ENV.SEND_NEW_LOGIN_EMAILS && meta.device) {
    await sendMailSafely(newLoginTemplate(user.email, user.displayName, meta.device, ENV.APP_URL))
  }
  return { session, user: publicUser(user) }
}

export function publicUser(u: { id: string; email: string; displayName: string | null; platformRole: string; emailVerifiedAt: Date | null; createdAt: Date; lastLoginAt?: Date | null }) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    platformRole: u.platformRole,
    emailVerified: Boolean(u.emailVerifiedAt),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt ?? null,
  }
}

export async function logout(sessionId: string, userId: string, meta: RequestMeta) {
  await prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'logout' } })
  await audit({ action: 'auth.logout', actorId: userId, ip: meta.ip, requestId: meta.requestId, entityType: 'Session', entityId: sessionId })
}

export async function requestPasswordReset(email: string, meta: RequestMeta) {
  const user = await prisma.user.findUnique({ where: { emailNormalized: normalizeEmail(email) } })
  if (!user || !user.isActive) return
  const token = generateToken()
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) } }),
  ])
  await audit({ action: 'auth.password.reset_requested', actorId: user.id, ip: meta.ip, requestId: meta.requestId })
  const url = new URL('/reset-password', ENV.APP_URL)
  url.searchParams.set('token', token)
  await sendMailSafely(passwordResetTemplate(user.email, user.displayName, url.toString()))
}

export async function resetPassword(token: string, password: string, meta: RequestMeta) {
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } })
  if (!row || row.usedAt || row.expiresAt <= new Date() || !row.user.isActive) throw badRequest('Reset link is invalid or expired')
  assertPasswordStrength(password, row.user.emailNormalized)
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } })
    if (consumed.count !== 1) throw badRequest('Reset link is invalid or expired')
    // A successful reset also proves email ownership and clears any lockout.
    await tx.user.update({
      where: { id: row.userId },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: row.user.emailVerifiedAt ?? new Date() },
    })
    await tx.session.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'password_reset' } })
    await audit({ action: 'auth.password.reset', actorId: row.userId, ip: meta.ip, requestId: meta.requestId }, tx)
  })
  await sendMailSafely(passwordChangedTemplate(row.user.email, row.user.displayName, ENV.APP_URL))
}

/** Changes the password and revokes every *other* session; the current one stays valid. */
export async function changePassword(userId: string, currentSessionId: string, currentPassword: string, newPassword: string, meta: RequestMeta) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    await audit({ action: 'auth.password.change_failed', outcome: 'FAILURE', actorId: userId, ip: meta.ip, requestId: meta.requestId })
    throw badRequest('Current password is incorrect')
  }
  if (currentPassword === newPassword) throw badRequest('New password must differ from the current password')
  assertPasswordStrength(newPassword, user.emailNormalized)
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS)
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: new Date() } })
    await tx.session.updateMany({ where: { userId, revokedAt: null, id: { not: currentSessionId } }, data: { revokedAt: new Date(), revokedReason: 'password_changed' } })
    await audit({ action: 'auth.password.changed', actorId: userId, ip: meta.ip, requestId: meta.requestId }, tx)
  })
  await sendMailSafely(passwordChangedTemplate(user.email, user.displayName, ENV.APP_URL))
}
