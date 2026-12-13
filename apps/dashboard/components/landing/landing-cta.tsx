"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useSession } from "@/hooks/use-session"

/* The button colours live in landing.css (.lp-btn and its variants), which is
   the same spec the console uses for .button. Nothing here sets a colour —
   an earlier version carried `text-white` utilities from when this page was
   dark, which made the ghost "Sign in" white on white. */
export function LandingCta({ variant = "nav" }: { variant?: "nav" | "hero" }) {
  const { me, isPending, unauthenticated } = useSession({ redirectToLogin: false })
  const signedIn = !isPending && !unauthenticated && Boolean(me)
  const workspace = me?.memberships?.[0]?.tenant?.id
  const target = workspace ? `/t/${workspace}` : "/workspaces"

  if (variant === "nav") {
    return (
      <div className="lp-nav-actions">
        {signedIn ? (
          <Link className="lp-btn lp-btn-primary" href={target}>
            <span>Open dashboard</span>
          </Link>
        ) : (
          <>
            <Link className="lp-btn lp-btn-ghost" href="/login">
              <span>Sign in</span>
            </Link>
            <Link className="lp-btn lp-btn-primary" href="/register">
              <span>Get started</span>
            </Link>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="lp-hero-actions">
      {signedIn ? (
        <Link className="lp-btn lp-btn-primary lp-btn-lg" href={target}>
          <span>Open your workspace</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : (
        <Link className="lp-btn lp-btn-primary lp-btn-lg" href="/register">
          <span>Create a workspace</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
      <a className="lp-btn lp-btn-ghost lp-btn-lg" href="#how">
        <span>See how it works</span>
      </a>
    </div>
  )
}
