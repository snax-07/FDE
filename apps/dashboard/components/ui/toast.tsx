"use client"

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { Icon } from "@/components/ui/icons"

type Toast = { id: number; message: string; tone: "ok" | "error" }
type ToastApi = { show: (message: string, tone?: Toast["tone"]) => void }

const Ctx = createContext<ToastApi>({ show: () => undefined })

export function useToast() {
  return useContext(Ctx)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])

  const show = useCallback((message: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev, { id, message, tone }])
    // An error stays long enough to read twice; a confirmation does not need to.
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), tone === "error" ? 7000 : 4000)
  }, [])

  const api = useMemo(() => ({ show }), [show])

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toast-wrap">
        {items.map((t) => (
          <div key={t.id} role="status" aria-live="polite" className={`toast ${t.tone === "error" ? "bad" : "ok"}`}>
            <span className="icon"><Icon name={t.tone === "error" ? "alert" : "checkCircle"} size={17} /></span>
            <span>{t.message}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss"
              style={{ height: 24, width: 24, marginLeft: "auto" }}
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
            >
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
