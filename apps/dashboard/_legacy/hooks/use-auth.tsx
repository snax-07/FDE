"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { api } from "@/lib/api/client"
import { ApiError } from "@/lib/api/errors"
import { rememberCsrfToken, clearCsrfToken } from "@/lib/auth/csrf"
import {
  getStoredIdentity,
  storeIdentity,
  clearStoredIdentity,
  type UserIdentity,
} from "@/lib/auth/session"
import type { Me, LoginResult } from "@/lib/api/types"
import { queryClient } from "@/lib/query/query-client"

export type { UserIdentity }

export type LoginInput = { email: string; password: string }

export type RegisterInput = {
  tenantName: string
  email: string
  password: string
  industry?: string | null
  isActive?: boolean
}

type AuthContextValue = {
  identity: UserIdentity | null
  isLoading: boolean
  signIn: (input: LoginInput) => Promise<void>
  signUp: (input: RegisterInput) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function meToIdentity(me: Me): UserIdentity {
  return {
    user: {
      id: me.user.id,
      email: me.user.email,
      displayName: me.user.displayName,
      platformRole: me.user.platformRole,
    },
    defaultTenantId: me.memberships[0]?.tenant.id ?? null,
    memberships: me.memberships.map((m) => ({
      tenant: m.tenant,
      role: m.role,
      joinedAt: m.joinedAt,
    })),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  // Rehydrate from sessionStorage to avoid a flash on soft navigation.
  const [identity, setIdentity] = useState<UserIdentity | null>(() => getStoredIdentity())
  const [isLoading, setIsLoading] = useState(true)

  // On mount, verify the session cookie is still valid by calling /auth/me.
  useEffect(() => {
    let mounted = true

    async function hydrate() {
      try {
        const me = await api<Me>("/auth/me")
        if (!mounted) return
        const next = meToIdentity(me)
        storeIdentity(next, (me.session as any)?.csrfToken)
        setIdentity(next)
      } catch (error) {
        if (!mounted) return
        if (error instanceof ApiError && error.status === 401) {
          // Session cookie expired or not present.
          clearStoredIdentity()
          setIdentity(null)
        }
        // For 5xx / network errors keep the cached identity so the UI
        // is still usable offline. The next mutation will force a re-auth.
      } finally {
        if (mounted) setIsLoading(false)
      }
    }

    void hydrate()
    return () => { mounted = false }
  }, [])

  const signIn = useCallback(async (input: LoginInput): Promise<void> => {
    const result = await api<LoginResult>("/auth/login", {
      method: "POST",
      body: { email: input.email.trim().toLowerCase(), password: input.password },
    })
    // Store CSRF token returned on login (cookie is set by server via Set-Cookie).
    rememberCsrfToken(result.csrfToken)

    // Fetch full identity
    const me = await api<Me>("/auth/me")
    const next = meToIdentity(me)
    storeIdentity(next, result.csrfToken)
    setIdentity(next)
    // Invalidate all cached queries — user may have different permissions.
    await queryClient.invalidateQueries()
  }, [])

  const signUp = useCallback(async (input: RegisterInput): Promise<void> => {
    await api("/auth/register", {
      method: "POST",
      body: {
        tenantName: input.tenantName.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.password,
        industry: input.industry ?? "saas",
        isActive: input.isActive ?? true,
      },
    })
    // Auto sign in after registration
    await signIn({ email: input.email, password: input.password })
  }, [signIn])

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await api("/auth/logout", { method: "POST" })
    } finally {
      clearStoredIdentity()
      clearCsrfToken()
      setIdentity(null)
      queryClient.clear()
      router.replace("/login")
    }
  }, [router])

  const value = useMemo<AuthContextValue>(
    () => ({ identity, isLoading, signIn, signUp, signOut }),
    [identity, isLoading, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider")
  return ctx
}
