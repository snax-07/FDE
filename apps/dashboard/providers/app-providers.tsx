"use client"

import { useState, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { makeQueryClient } from "@/lib/query/query-client"
import { ToastProvider } from "@/components/ui/toast"

export function AppProviders({ children }: { children: ReactNode }) {
  // Created in state so each browser session gets exactly one client and it is
  // never shared across requests during SSR.
  const [client] = useState(makeQueryClient)
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  )
}
