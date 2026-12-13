import { z } from 'zod'

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(254)

/** Shape only; strength rules live in modules/auth/password-policy.ts. */
export const newPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .refine((p) => new TextEncoder().encode(p).length <= 72, 'Password must not exceed 72 bytes')

export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
  /** Name of the workspace created for this user. Omitted when joining via an invitation. */
  tenantName: z.string().trim().min(2).max(80).optional(),
  /** Free text shown on the workspace; never used for access decisions. */
  industry: z.string().trim().min(2).max(60).optional(),
  invitationToken: z.string().min(32).max(128).optional(),
})

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  /** "cookie" (browser, default) or "token" (programmatic client receives a bearer token). */
  mode: z.enum(['cookie', 'token']).default('cookie'),
})

export const tokenSchema = z.object({ token: z.string().min(32).max(128) })
export const emailOnlySchema = z.object({ email: emailSchema })
export const resetPasswordSchema = z.object({ token: z.string().min(32).max(128), password: newPasswordSchema })
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: newPasswordSchema })
export const updateProfileSchema = z.object({ displayName: z.string().trim().min(1).max(80) })

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
