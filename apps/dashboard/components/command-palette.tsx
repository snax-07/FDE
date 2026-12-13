"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { useTenants } from "@/features/tenant"
import { usePermissions } from "@/hooks/use-permissions"
import { navigation } from "@/components/navigation"
import { Icon, type IconName } from "@/components/ui/icons"

type Entry = { id: string; label: string; hint?: string; group: string; icon: IconName; href: string }

/**
 * Global search over what this user can actually reach: the pages their role
 * allows in this workspace, plus their other workspaces. It deliberately does
 * not search records — there is no cross-resource search endpoint, and faking
 * one client-side would miss everything past the first page.
 */
export function CommandPalette({ tenantId, open, onClose }: { tenantId: string; open: boolean; onClose: () => void }) {
  // Mounted only while open, so the query and the cursor reset themselves.
  if (!open) return null
  return <Palette tenantId={tenantId} onClose={onClose} />
}

function Palette({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const router = useRouter()
  const tenants = useTenants()
  const { can, ready } = usePermissions(tenantId)
  const [q, setQ] = useState("")
  const [cursor, setCursor] = useState(0)

  const entries = useMemo<Entry[]>(() => {
    const pages = navigation(tenantId).flatMap((g) =>
      g.items
        .filter((i) => !i.needs || (ready && can(...i.needs)))
        .map((i) => ({ id: i.href, label: i.label, hint: i.hint, group: g.label, icon: i.icon, href: i.href })),
    )
    const workspaces = (tenants.data ?? [])
      .filter((t) => t.id !== tenantId)
      .map((t) => ({ id: t.id, label: t.name, hint: "Switch workspace", group: "Workspaces", icon: "building" as IconName, href: `/t/${t.id}` }))
    const account: Entry[] = [
      { id: "account", label: "Your account", hint: "Profile, password, sessions", group: "Account", icon: "user", href: "/account" },
      { id: "all-workspaces", label: "All workspaces", hint: "Create or open another workspace", group: "Account", icon: "grid", href: "/workspaces" },
    ]
    return [...pages, ...workspaces, ...account]
  }, [tenantId, tenants.data, can, ready])

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return entries
    return entries.filter((e) => `${e.label} ${e.hint ?? ""} ${e.group}`.toLowerCase().includes(needle))
  }, [entries, q])

  // Clamped at render rather than reset in an effect: typing shrinks the list,
  // and the highlight should simply never point past the end of it.
  const active = Math.min(cursor, Math.max(0, results.length - 1))

  const go = (href: string) => {
    onClose()
    router.push(href)
  }

  const grouped = results.reduce<Record<string, Entry[]>>((acc, e) => {
    ;(acc[e.group] ??= []).push(e)
    return acc
  }, {})

  return (
    <div className="cmdk-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search">
        <div className="cmdk-input">
          <span className="icon"><Icon name="search" size={18} /></span>
          <input
            autoFocus
            value={q}
            placeholder="Jump to a page or workspace…"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose()
              if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)) }
              if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)) }
              if (e.key === "Enter" && results[active]) { e.preventDefault(); go(results[active].href) }
            }}
          />
          <kbd>Esc</kbd>
        </div>

        <div className="cmdk-list">
          {results.length === 0 ? (
            <p className="cmdk-empty">Nothing matches “{q}”.</p>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group}>
                <div className="cmdk-group">{group}</div>
                {items.map((e) => {
                  const index = results.indexOf(e)
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className="cmdk-item"
                      data-active={index === active}
                      onMouseEnter={() => setCursor(index)}
                      onClick={() => go(e.href)}
                    >
                      <span className="icon"><Icon name={e.icon} size={16} /></span>
                      <span>{e.label}</span>
                      {e.hint ? <small>{e.hint}</small> : null}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmdk-foot">
          <span><kbd>↑</kbd> <kbd>↓</kbd> to move</span>
          <span><kbd>↵</kbd> to open</span>
        </div>
      </div>
    </div>
  )
}
