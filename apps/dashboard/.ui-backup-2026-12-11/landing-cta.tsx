
"use client"

import Link from "next/link"
import { useSession } from "@/hooks/use-session"

export function LandingCta({ variant = "nav" }: { variant?: "nav" | "hero" }) {
  const { me, isPending, unauthenticated } = useSession({ redirectToLogin: false })
  const signedIn = !isPending && !unauthenticated && Boolean(me)
  const workspace = me?.memberships?.[0]?.tenant?.id
  const target = workspace ? `/t/${workspace}` : "/workspaces"

  if (variant === "nav") {
    return (
      <div className="lp-nav-actions">
        {signedIn ? (
          <Link className="lp-btn lp-btn-primary text-white" href={target}>
            <span className="text-white">Open dashboard</span>
          </Link>
        ) : (
          <>
            <Link className="lp-btn lp-btn-ghost text-white" href="/login">
              <span className="text-white">Sign in</span>
            </Link>
            <Link className="lp-btn lp-btn-primary text-white" href="/register">
              <span className="text-white">Get started</span>
            </Link>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="lp-hero-actions">
      {signedIn ? (
        <Link className="lp-btn lp-btn-primary lp-btn-lg text-white" href={target}>
          <span className="text-white">Open your workspace</span>
        </Link>
      ) : (
        <Link className="lp-btn lp-btn-primary lp-btn-lg text-white" href="/register">
          <span className="text-white">Create a workspace</span>
        </Link>
      )}
      <a className="lp-btn lp-btn-ghost lp-btn-lg text-white" href="#how">
        <span className="text-black">See how it works</span>
      </a>
    </div>
  )
}
