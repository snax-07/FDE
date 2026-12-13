"use client"

import { use } from "react"
import { AppShell } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { ErrorState, Loading } from "@/components/ui/states"

/**
 * Tenant gate. A tenant the caller cannot reach answers 404 by design — the API
 * does not distinguish "missing" from "not yours" — so that is what we show.
 */
export default function TenantLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  const { query } = usePermissions(tenantId)

  if (query.isPending) return <div className="loading-screen"><Loading label="Opening workspace…" /></div>
  if (query.isError) {
    return (
      <div className="loading-screen">
        <ErrorState
          error={query.error}
          title="Workspace unavailable"
          onRetry={() => void query.refetch()}
        />
      </div>
    )
  }

  return <AppShell tenantId={tenantId}>{children}</AppShell>
}
