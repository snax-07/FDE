"use client"

import { useSession } from "@/hooks/use-session"
import { ErrorState, Loading } from "@/components/ui/states"

/**
 * Auth gate for everything behind a session. The session hook redirects on a
 * 401, so this only has to cover "still checking" and "the check itself broke".
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { isPending, isError, error, unauthenticated, refresh } = useSession()

  if (isPending || unauthenticated) return <div className="loading-screen"><Loading label="Checking your session…" /></div>
  if (isError) {
    return (
      <div className="loading-screen">
        <ErrorState error={error} title="Could not load your account" onRetry={() => void refresh()} />
      </div>
    )
  }
  return <>{children}</>
}
