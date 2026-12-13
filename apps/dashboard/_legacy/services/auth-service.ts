/**
 * Auth service — thin wrappers around /auth/* endpoints.
 * Session tokens are managed via HttpOnly cookies (server-side).
 * This module only handles request construction and response shaping.
 */
import { api } from "@/lib/api/client"
import type { Me, LoginResult } from "@/lib/api/types"

export type { LoginResult }

export type LoginInput = { email: string; password: string }

export type RegisterInput = {
  tenantName: string
  email: string
  password: string
  industry?: string | null
  isActive?: boolean
  tenantSlug?: string
}

export async function register(input: RegisterInput): Promise<void> {
  await api("/auth/register", {
    method: "POST",
    body: {
      tenantName: input.tenantName.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
      industry: input.industry ?? "saas",
      isActive: input.isActive ?? true,
      ...(input.tenantSlug ? { tenantSlug: input.tenantSlug } : {}),
    },
  })
}

export async function login(input: LoginInput): Promise<LoginResult> {
  return api<LoginResult>("/auth/login", {
    method: "POST",
    body: { email: input.email.trim().toLowerCase(), password: input.password },
  })
}

export async function currentUser(): Promise<Me> {
  return api<Me>("/auth/me")
}

export async function logout(): Promise<void> {
  await api("/auth/logout", { method: "POST" })
}
