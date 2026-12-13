"use client"

import { useEffect, useRef } from "react"

type Node = {
  x: number
  y: number
  z: number
  h: number
  kind: "core" | "agent" | "tool"
}

type Edge = { a: number; b: number }
type Pulse = { edge: number; t: number; speed: number }

const COLS = 7
const ROWS = 6
const NODE_SIZE = 15
const MAX_PULSES = 16

function buildScene(): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = []
  const edges: Edge[] = []

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const index = row * COLS + col
      const wave = Math.sin(col * 1.7 + row * 1.1)
      const h = 18 + Math.abs(wave) * 43 + ((col + row) % 3) * 8
      const isCore = col === 3 && row === 2
      const isAgent = !isCore && (col + row * 2) % 5 === 0
      nodes.push({
        x: (col - (COLS - 1) / 2) * 66,
        y: (row - (ROWS - 1) / 2) * 66,
        z: 0,
        h: isCore ? 84 : h,
        kind: isCore ? "core" : isAgent ? "agent" : "tool",
      })

      if (col > 0) edges.push({ a: index - 1, b: index })
      if (row > 0) edges.push({ a: index - COLS, b: index })
    }
  }

  return { nodes, edges }
}

export function AgentNetwork() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d", { alpha: true })
    if (!ctx) return

    const { nodes, edges } = buildScene()
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const pulses: Pulse[] = []

    let width = 0
    let height = 0
    let dpr = 1
    let raf = 0
    let visible = true
    let last = performance.now()
    let time = 0
    let targetTiltX = 0
    let targetTiltY = 0
    let tiltX = 0
    let tiltY = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = rect.width
      height = rect.height
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    const onPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      targetTiltY = ((event.clientX - rect.left) / rect.width - 0.5) * 0.25
      targetTiltX = ((event.clientY - rect.top) / rect.height - 0.5) * 0.16
    }

    const onLeave = () => {
      targetTiltX = 0
      targetTiltY = 0
    }

    canvas.addEventListener("pointermove", onPointer)
    canvas.addEventListener("pointerleave", onLeave)

    const project = (x: number, y: number, z: number) => {
      const cosY = Math.cos(tiltY)
      const sinY = Math.sin(tiltY)
      const rx = x * cosY - y * sinY
      const ry = x * sinY + y * cosY
      const cosX = Math.cos(tiltX)
      const sinX = Math.sin(tiltX)
      const py = ry * cosX - z * sinX
      const pz = ry * sinX + z * cosX
      const isoX = (rx - py) * 0.86
      const isoY = (rx + py) * 0.43 - pz
      const scale = Math.min(width / 520, height / 430)
      return {
        sx: width * 0.52 + isoX * scale,
        sy: height * 0.55 + isoY * scale,
        depth: pz,
      }
    }

    const drawGrid = () => {
      ctx.save()
      ctx.lineWidth = 0.7
      for (let i = -5; i <= 5; i++) {
        const a = project(i * 64, -320, -2)
        const b = project(i * 64, 320, -2)
        const c = project(-320, i * 64, -2)
        const d = project(320, i * 64, -2)
        ctx.strokeStyle =
          i === 0 ? "rgba(99,102,241,.22)" : "rgba(15,23,42,.065)"
        ctx.beginPath()
        ctx.moveTo(a.sx, a.sy)
        ctx.lineTo(b.sx, b.sy)
        ctx.moveTo(c.sx, c.sy)
        ctx.lineTo(d.sx, d.sy)
        ctx.stroke()
      }
      ctx.restore()
    }

    const drawPrism = (node: Node, index: number) => {
      const base = node.z
      const top = node.z + node.h
      const s = NODE_SIZE
      const bottom = [
        project(node.x - s, node.y - s, base),
        project(node.x + s, node.y - s, base),
        project(node.x + s, node.y + s, base),
        project(node.x - s, node.y + s, base),
      ]
      const topPoints = [
        project(node.x - s, node.y - s, top),
        project(node.x + s, node.y - s, top),
        project(node.x + s, node.y + s, top),
        project(node.x - s, node.y + s, top),
      ]
      const center = project(node.x, node.y, top)
      const isCore = node.kind === "core"
      const isAgent = node.kind === "agent"
      const accent = isCore ? "#818cf8" : isAgent ? "#38bdf8" : "#64748b"

      ctx.save()
      const shadow = ctx.createRadialGradient(
        center.sx,
        center.sy + node.h * 0.34,
        2,
        center.sx,
        center.sy + node.h * 0.34,
        42,
      )
      shadow.addColorStop(
        0,
        isCore ? "rgba(99,102,241,.24)" : "rgba(15,23,42,.18)",
      )
      shadow.addColorStop(1, "rgba(0,0,0,0)")
      ctx.fillStyle = shadow
      ctx.beginPath()
      ctx.arc(center.sx, center.sy + node.h * 0.34, 42, 0, Math.PI * 2)
      ctx.fill()

      const faces = [
        [0, 1, 1, 0],
        [1, 2, 2, 1],
        [2, 3, 3, 2],
        [3, 0, 0, 3],
      ]

      faces.forEach(([a, b, c, d], face) => {
        ctx.beginPath()
        ctx.moveTo(topPoints[a].sx, topPoints[a].sy)
        ctx.lineTo(topPoints[b].sx, topPoints[b].sy)
        ctx.lineTo(bottom[c].sx, bottom[c].sy)
        ctx.lineTo(bottom[d].sx, bottom[d].sy)
        ctx.closePath()
        ctx.fillStyle =
          face % 2 === 0
            ? isCore
              ? "rgba(99,102,241,.68)"
              : "rgba(148,163,184,.76)"
            : isCore
              ? "rgba(67,56,202,.72)"
              : "rgba(100,116,139,.72)"
        ctx.fill()
        ctx.strokeStyle = "rgba(255,255,255,.5)"
        ctx.lineWidth = 0.65
        ctx.stroke()
      })

      const topGradient = ctx.createLinearGradient(
        topPoints[0].sx,
        topPoints[0].sy,
        topPoints[2].sx,
        topPoints[2].sy,
      )
      topGradient.addColorStop(
        0,
        isCore ? "#c4b5fd" : isAgent ? "#67e8f9" : "#cbd5e1",
      )
      topGradient.addColorStop(
        1,
        isCore ? "#6366f1" : isAgent ? "#0284c7" : "#64748b",
      )
      ctx.beginPath()
      ctx.moveTo(topPoints[0].sx, topPoints[0].sy)
      topPoints.slice(1).forEach((point) => ctx.lineTo(point.sx, point.sy))
      ctx.closePath()
      ctx.fillStyle = topGradient
      ctx.fill()
      ctx.strokeStyle = isCore
        ? "rgba(224,231,255,.9)"
        : "rgba(255,255,255,.72)"
      ctx.lineWidth = isCore ? 1.1 : 0.7
      ctx.stroke()

      if (isCore || isAgent) {
        const glow = ctx.createRadialGradient(
          center.sx,
          center.sy,
          0,
          center.sx,
          center.sy,
          isCore ? 25 : 16,
        )
        glow.addColorStop(0, accent)
        glow.addColorStop(0.22, `${accent}99`)
        glow.addColorStop(1, `${accent}00`)
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(center.sx, center.sy, isCore ? 25 : 16, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.restore()
      return { index, depth: center.depth, sx: center.sx, sy: center.sy }
    }

    const draw = (now: number) => {
      const dt = Math.min(64, now - last)
      last = now
      if (!reduced) {
        time += dt * 0.001
        tiltX += (targetTiltX - tiltX) * 0.055
        tiltY += (targetTiltY - tiltY) * 0.055
      }

      ctx.clearRect(0, 0, width, height)
      drawGrid()

      const points = nodes.map((node) => project(node.x, node.y, node.h))

      edges.forEach((edge) => {
        const a = points[edge.a]
        const b = points[edge.b]
        ctx.strokeStyle = "rgba(99,102,241,.24)"
        ctx.lineWidth = 0.85
        ctx.beginPath()
        ctx.moveTo(a.sx, a.sy)
        ctx.lineTo(b.sx, b.sy)
        ctx.stroke()
      })

      if (!reduced) {
        if (pulses.length < MAX_PULSES && Math.random() < 0.07) {
          pulses.push({
            edge: (Math.random() * edges.length) | 0,
            t: 0,
            speed: 0.0008 + Math.random() * 0.001,
          })
        }

        for (let i = pulses.length - 1; i >= 0; i--) {
          const pulse = pulses[i]
          pulse.t += pulse.speed * dt
          if (pulse.t >= 1) {
            pulses.splice(i, 1)
            continue
          }
          const edge = edges[pulse.edge]
          const a = points[edge.a]
          const b = points[edge.b]
          const x = a.sx + (b.sx - a.sx) * pulse.t
          const y = a.sy + (b.sy - a.sy) * pulse.t
          const life = Math.sin(pulse.t * Math.PI)
          ctx.fillStyle = `rgba(103,232,249,${life * 0.95})`
          ctx.beginPath()
          ctx.arc(x, y, 2.1, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      const order = nodes
        .map((node, index) => ({ node, index, depth: project(node.x, node.y, node.h).depth }))
        .sort((a, b) => a.depth - b.depth)

      order.forEach(({ node, index }) => drawPrism(node, index))

      const core = nodes.find((node) => node.kind === "core")
      if (core) {
        const point = project(core.x, core.y, core.h)
        const ring = 34 + Math.sin(time * 2.2) * 3
        ctx.strokeStyle = "rgba(99,102,241,.28)"
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(point.sx, point.sy, ring, ring * 0.38, 0, 0, Math.PI * 2)
        ctx.stroke()
      }

      if (!reduced && visible) raf = requestAnimationFrame(draw)
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        cancelAnimationFrame(raf)
        if (visible) {
          last = performance.now()
          raf = requestAnimationFrame(draw)
        }
      },
      { threshold: 0.01 },
    )
    io.observe(canvas)

    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden && visible && !reduced) {
        last = performance.now()
        raf = requestAnimationFrame(draw)
      }
    }

    document.addEventListener("visibilitychange", onVisibility)
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      io.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      canvas.removeEventListener("pointermove", onPointer)
      canvas.removeEventListener("pointerleave", onLeave)
    }
  }, [])

  return <canvas ref={canvasRef} className="lp-canvas" aria-hidden="true" />
}
