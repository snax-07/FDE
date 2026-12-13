"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import Dashboard from "@/components/dashboard"
import { useAuth } from "@/hooks/use-auth"

export default function DashboardPage() {
  const router = useRouter()
  const { identity, isLoading } = useAuth()

  useEffect(() => {
    if (!isLoading && !identity) {
      router.replace("/login")
    }
  }, [isLoading, identity, router])

  if (isLoading || !identity) {
    return (
      <main style={{ padding: 32, fontFamily: "sans-serif" }}>
        <p>Loading workspace…</p>
      </main>
    )
  }

  return <Dashboard />
}
