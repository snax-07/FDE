"use client"

import { useEffect, useRef } from "react"
import {
  Boxes,
  CheckCircle2,
  GitBranch,
  LockKeyhole,
  Radio,
  ShieldCheck,
} from "lucide-react"

const ICONS = {
  git: GitBranch,
  providers: Boxes,
  targets: Radio,
  gates: CheckCircle2,
  permissions: LockKeyhole,
  audit: ShieldCheck,
} as const

type StackItem = {
  k: string
  d: string
  icon: keyof typeof ICONS
}

export function ScrollStack({ items }: { items: readonly StackItem[] }) {
  const sectionRef = useRef<HTMLElement | null>(null)
  const cardRefs = useRef<(HTMLElement | null)[]>([])

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) {
      section.dataset.reduced = "true"
      return
    }

    let frame = 0
    const update = () => {
      const rect = section.getBoundingClientRect()
      const scrollable = Math.max(1, section.offsetHeight - window.innerHeight)
      const progress = Math.max(0, Math.min(1, -rect.top / scrollable))
      const active = progress * (items.length + 1)

      cardRefs.current.forEach((card, index) => {
        if (!card) return

        const entry = Math.max(0, Math.min(1, active - index))
        const stacked = Math.max(0, active - (index + 1))
        const y =
          index === 0
            ? -stacked * 18
            : (1 - entry) * window.innerHeight - stacked * 18
        const scale = 1 - stacked * 0.022

        card.style.transform = `translate3d(0, ${y}px, 0) scale(${scale})`
        card.style.opacity = active < index ? "0" : "1"
      })
    }

    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        update()
      })
    }

    section.dataset.ready = "true"
    update()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [items.length])

  return (
    <section
      ref={sectionRef}
      className="lp-scroll-stack"
      aria-labelledby="stack-title"
    >
      <div className="lp-scroll-stack__pin">
        <div className="lp-scroll-stack__intro">
          <p className="lp-kicker">CONTROL-PLANE PRIMITIVES</p>
          <h2 id="stack-title">One place to operate every agent</h2>
          <p>
            The model is only one layer. ForgeOps keeps the surrounding controls
            visible, accountable and in the same workspace.
          </p>
          <span className="lp-scroll-stack__hint">Scroll to inspect</span>
        </div>

        <div className="lp-scroll-stack__cards">
          {items.map(({ k, d, icon }, index) => {
            const Icon = ICONS[icon]
            return (
            <article
              key={k}
              ref={(element) => {
                cardRefs.current[index] = element
              }}
              className="lp-stack-card"
              style={{ zIndex: index + 1 }}
            >
              <div className="lp-stack-card__top">
                <span className="lp-card-icon">
                  <Icon aria-hidden="true" />
                </span>
                <span className="lp-stack-card__count">
                  {String(index + 1).padStart(2, "0")} /{" "}
                  {String(items.length).padStart(2, "0")}
                </span>
              </div>
              <div>
                <h3>{k}</h3>
                <p>{d}</p>
              </div>
              <div className="lp-stack-card__status">
                <span />
                SERVER-ENFORCED
              </div>
            </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
