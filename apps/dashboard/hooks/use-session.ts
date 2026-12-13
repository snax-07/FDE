"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import { ApiError } from "@/lib/api/errors"
import { clearCsrfToken } from "@/lib/auth/csrf"
import { useMe } from "@/features/auth"
import { authKeys } from "@/features/auth"
/**
 * Single source of truth for "is there a session". /auth/me answering 401 is a
 * definite "no", not a failure to retry — the query is configured accordingly.
 */
export function useSession({ redirectToLogin = true } = {}) {
  const router = useRouter()
  const qc = useQueryClient()
  const me = useMe()

  const unauthenticated = me.isError && me.error instanceof ApiError && me.error.isUnauthenticated

  useEffect(() => {
    if (!redirectToLogin || !unauthenticated) return
    clearCsrfToken()
    const next = typeof window === "undefined" ? "/" : window.location.pathname + window.location.search
    router.replace(`/login?next=${encodeURIComponent(next)}`)
  }, [unauthenticated, redirectToLogin, router])

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" })
    } catch {
      // Already gone server-side; clearing locally is still correct.
    }
    clearCsrfToken()
    qc.clear()
    router.replace("/login")
  }, [qc, router])

  return {
    me: me.data,
    isPending: me.isPending,
    isError: me.isError && !unauthenticated,
    error: me.error,
    unauthenticated,
    refresh: () => qc.invalidateQueries({ queryKey: authKeys.me() }),
    signOut,
  }
}
