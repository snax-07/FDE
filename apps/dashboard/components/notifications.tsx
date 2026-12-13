"use client"

import Link from "next/link"
import { useCallback, useState } from "react"
import { useMarkRead, useNotifications } from "@/features/notifications"
import { useDismiss } from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { timeAgo } from "@/lib/format"

/**
 * Notification bell. The list is already scoped server-side to tenants the user
 * still belongs to, so a notification for a workspace they left never appears.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const notifications = useNotifications()
  const markRead = useMarkRead()
  const ref = useDismiss<HTMLDivElement>(open, useCallback(() => setOpen(false), []))

  const unread = notifications.data?.meta ? (notifications.data.meta as unknown as { unread: number }).unread ?? 0 : 0
  const items = notifications.data?.data ?? []

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className={`icon-button${unread > 0 ? " has-dot" : ""}`}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bell" size={17} />
        {unread > 0 ? <span className="dot-mark" aria-hidden /> : null}
      </button>

      {open ? (
        <div className="menu menu-down" role="menu" aria-label="Notifications" style={{ width: 352, maxHeight: 440, overflowY: "auto", padding: 0 }}>
          <div className="panel-heading" style={{ minHeight: 46, padding: "10px 14px" }}>
            <strong>Notifications</strong>
            {unread > 0 ? (
              <button type="button" className="text-button" onClick={() => markRead.mutate("all")}>Mark all read</button>
            ) : null}
          </div>

          {notifications.isPending ? (
            <div style={{ padding: 10 }}>
              {[0, 1, 2].map((i) => (
                <div className="skeleton-row" key={i} style={{ border: 0, padding: "8px 6px" }}>
                  <span className="skeleton" style={{ width: "60%" }} />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="empty-state" style={{ padding: "28px 18px" }}>
              <span className="empty-art" style={{ height: 44, width: 44, marginBottom: 12 }}><Icon name="bell" size={18} /></span>
              <strong style={{ fontSize: "var(--t-base)" }}>You are all caught up</strong>
              <p style={{ fontSize: "var(--t-sm)" }}>Approvals, failed runs and invitations show up here.</p>
            </div>
          ) : (
            items.map((n) => {
              const body = (
                <>
                  <strong style={{ display: "block", fontSize: "var(--t-sm)", color: "var(--ink)" }}>{n.title}</strong>
                  {n.body ? <span className="dim" style={{ display: "block", fontSize: "var(--t-xs)" }}>{n.body}</span> : null}
                  <small className="dim" style={{ display: "block", fontSize: "var(--t-2xs)", marginTop: 3 }}>{timeAgo(n.createdAt)}</small>
                </>
              )
              return (
                <div
                  key={n.id}
                  className="activity-row"
                  style={{ alignItems: "flex-start", background: n.readAt ? undefined : "var(--accent-wash)", padding: "11px 14px" }}
                  onMouseEnter={() => { if (!n.readAt) markRead.mutate(n.id) }}
                >
                  {n.link ? (
                    <Link href={n.link} onClick={() => setOpen(false)} style={{ textDecoration: "none", color: "inherit", display: "block", width: "100%" }}>
                      {body}
                    </Link>
                  ) : <div style={{ width: "100%" }}>{body}</div>}
                </div>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}
