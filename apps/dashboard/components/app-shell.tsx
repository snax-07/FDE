"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useSession } from "@/hooks/use-session"
import { usePermissions } from "@/hooks/use-permissions"
import { useTenants } from "@/features/tenant"
import { initials } from "@/lib/format"
import { NotificationBell } from "@/components/notifications"
import { CommandPalette } from "@/components/command-palette"
import { activeHref, navigation } from "@/components/navigation"
import { Icon } from "@/components/ui/icons"
import { useDismiss } from "@/components/ui/primitives"

const COLLAPSE_KEY = "forgeops:sidebar-collapsed"

export function AppShell({ tenantId, children }: { tenantId: string; children: ReactNode }) {
  const pathname = usePathname()
  const { me, signOut } = useSession()
  const { tenant, can, ready } = usePermissions(tenantId)
  const tenants = useTenants()

  const [collapsed, setCollapsed] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [wsOpen, setWsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [search, setSearch] = useState(false)

  // Restore the rail preference after hydration: localStorage does not exist on
  // the server, so this genuinely cannot be derived during render.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a browser-only store
    try { setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1") } catch { /* private mode */ }
  }, [])
  const toggleCollapsed = useCallback(() => {
    setCollapsed((v) => {
      try { window.localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1") } catch { /* private mode */ }
      return !v
    })
  }, [])

  // Overlays are navigation state, not page state: a route change closes them.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closing overlays on navigation
    setDrawer(false)
    setWsOpen(false)
    setProfileOpen(false)
  }, [pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((v) => !v) }
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? "")) {
        e.preventDefault(); setSearch(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const wsRef = useDismiss<HTMLDivElement>(wsOpen, useCallback(() => setWsOpen(false), []))
  const profileRef = useDismiss<HTMLDivElement>(profileOpen, useCallback(() => setProfileOpen(false), []))

  const current = tenant?.name ?? tenants.data?.find((x) => x.id === tenantId)?.name ?? "Workspace"
  const here = activeHref(pathname, tenantId)
  const section = navigation(tenantId).flatMap((g) => g.items).find((i) => i.href === here)

  return (
    <div className={`app-shell${collapsed ? " collapsed" : ""}${drawer ? " drawer" : ""}`}>
      <div className="scrim" role="presentation" onClick={() => setDrawer(false)} />

      <aside className="sidebar" aria-label="Workspace navigation">
        <Link href="/workspaces" className="brand">
          <span className="brand-mark" aria-hidden>F</span>
          <span className="brand-copy">
            <strong>ForgeOps</strong>
            <small>CONTROL PLANE</small>
          </span>
        </Link>

        <div ref={wsRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="ws-switch"
            aria-expanded={wsOpen}
            aria-haspopup="menu"
            title={current}
            onClick={() => setWsOpen((v) => !v)}
          >
            <span className="ws-mark" aria-hidden>{initials(current, "W")}</span>
            <span className="ws-copy">
              <small>Workspace</small>
              <strong>{current}</strong>
            </span>
            <span className="ws-chevron icon" aria-hidden><Icon name="chevronDown" size={15} /></span>
          </button>

          {wsOpen ? (
            <div className="menu menu-up" role="menu" aria-label="Switch workspace" style={{ bottom: "auto", top: "calc(100% + 6px)" }}>
              <div className="menu-label">Your workspaces</div>
              {(tenants.data ?? []).map((t) => (
                <Link key={t.id} href={`/t/${t.id}`} role="menuitem" className={`menu-item${t.id === tenantId ? " is-active" : ""}`}>
                  <span className="icon"><Icon name={t.id === tenantId ? "check" : "building"} size={15} /></span>
                  <span className="truncate">{t.name}</span>
                </Link>
              ))}
              <div className="menu-sep" />
              <Link href="/workspaces" role="menuitem" className="menu-item">
                <span className="icon"><Icon name="grid" size={15} /></span>
                All workspaces
              </Link>
            </div>
          ) : null}
        </div>

        <nav className="nav" aria-label="Main">
          {navigation(tenantId).map((group) => {
            // While permissions are loading, show nothing rather than flashing
            // a menu that is about to shrink.
            const items = group.items.filter((i) => !i.needs || (ready && can(...i.needs)))
            if (!items.length) return null
            return (
              <div className="nav-group" key={group.label}>
                <div className="nav-group-label">{group.label}</div>
                <div className="nav-group-rule" aria-hidden />
                {items.map((item) => {
                  const active = item.href === here
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      className={active ? "nav-item selected" : "nav-item"}
                      aria-current={active ? "page" : undefined}
                    >
                      <span className="icon"><Icon name={item.icon} size={16} /></span>
                      <span className="nav-label">{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            )
          })}
        </nav>

        <div className="sidebar-footer" ref={profileRef}>
          <button
            type="button"
            className="profile-button"
            onClick={() => setProfileOpen((v) => !v)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            title={me?.user.displayName ?? me?.user.email ?? "Account"}
          >
            <span className="avatar" aria-hidden>{initials(me?.user.displayName ?? me?.user.email)}</span>
            <span className="profile-copy">
              <strong>{me?.user.displayName ?? me?.user.email ?? "…"}</strong>
              <small>{tenant?.role?.name ?? "Member"}</small>
            </span>
          </button>

          {profileOpen ? (
            <div className="menu profile-menu" role="menu" aria-label="Account">
              <Link href="/account" role="menuitem" className="menu-item">
                <span className="icon"><Icon name="user" size={15} /></span>Your account
              </Link>
              <Link href="/workspaces" role="menuitem" className="menu-item">
                <span className="icon"><Icon name="grid" size={15} /></span>All workspaces
              </Link>
              <div className="menu-sep" />
              <button type="button" role="menuitem" className="menu-item danger" onClick={() => void signOut()}>
                <span className="icon"><Icon name="logout" size={15} /></span>Sign out
              </button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button sidebar-toggle tip"
              data-tip={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => {
                // The same control opens the drawer on a phone and collapses
                // the rail on a desktop — one affordance, two layouts.
                if (window.matchMedia("(max-width: 860px)").matches) setDrawer((v) => !v)
                else toggleCollapsed()
              }}
            >
              <Icon name="panelLeft" size={17} />
            </button>

            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link href={`/t/${tenantId}`} className="truncate">{current}</Link>
              {section && section.href !== `/t/${tenantId}` ? (
                <>
                  <b aria-hidden>/</b>
                  <strong>{section.label}</strong>
                </>
              ) : null}
            </nav>
          </div>

          <div className="top-actions">
            <button type="button" className="search-trigger" onClick={() => setSearch(true)} aria-label="Search">
              <Icon name="search" size={15} />
              <span>Search…</span>
              <kbd>⌘K</kbd>
            </button>
            <NotificationBell />
          </div>
        </header>

        <main id="main">{children}</main>
      </div>

      <CommandPalette tenantId={tenantId} open={search} onClose={() => setSearch(false)} />
    </div>
  )
}

/** Page header used by every screen, so titles and actions line up. */
export function PageHeader({
  title, description, actions, eyebrow, back, tabs,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
  back?: { href: string; label: string }
  tabs?: ReactNode
}) {
  return (
    <header className="page-heading">
      {back ? (
        <Link href={back.href} className="text-button" style={{ marginBottom: 10 }}>
          <Icon name="arrowLeft" size={14} />
          {back.label}
        </Link>
      ) : null}
      <div className="page-heading-row">
        <div style={{ minWidth: 0 }}>
          {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </div>
      {tabs}
    </header>
  )
}
