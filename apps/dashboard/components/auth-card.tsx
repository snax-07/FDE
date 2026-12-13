"use client"

import type { ReactNode } from "react"
import { Icon, type IconName } from "@/components/ui/icons"

/**
 * Every authentication screen opens the same way: the mark, one heading, one
 * line of context. Keeping it here is what stops six screens from drifting
 * into six slightly different headers.
 */
export function AuthHead({ title, intro }: { title: string; intro?: ReactNode }) {
  return (
    <>
      <div className="login-brand">
        <span className="brand-mark" aria-hidden>F</span>
        <strong>ForgeOps</strong>
      </div>
      <h1>{title}</h1>
      {intro ? <p className="login-intro">{intro}</p> : null}
    </>
  )
}

/** The terminal state of a flow: something was sent, verified or failed. */
export function AuthResult({
  icon, tone = "accent", title, children, actions,
}: {
  icon: IconName
  tone?: "accent" | "ok" | "bad"
  title: string
  children?: ReactNode
  actions?: ReactNode
}) {
  const color = tone === "ok" ? "var(--ok)" : tone === "bad" ? "var(--bad)" : "var(--accent)"
  return (
    <>
      <div className="login-brand">
        <span className="brand-mark" aria-hidden>F</span>
        <strong>ForgeOps</strong>
      </div>
      <span className="empty-art" style={{ color, marginBottom: 18 }}><Icon name={icon} size={24} /></span>
      <h1>{title}</h1>
      {children ? <p className="login-intro" style={{ marginTop: 10 }}>{children}</p> : null}
      {actions}
    </>
  )
}
