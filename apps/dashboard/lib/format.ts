/** Display helpers. Everything tolerates null so pages never guard inline. */

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—"
  const ms = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(ms)) return "—"
  if (ms < 0) return "just now"
  const units: Array<[number, string]> = [
    [60_000, "s"],
    [3_600_000, "m"],
    [86_400_000, "h"],
    [2_592_000_000, "d"],
  ]
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s ago`
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h ago`
  if (ms < 2_592_000_000) return `${Math.round(ms / 86_400_000)}d ago`
  void units
  return new Date(iso).toLocaleDateString()
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString()
}

export function duration(ms: number | null | undefined): string {
  if (ms == null) return "—"
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const m = Math.floor(ms / 60_000)
  return `${m}m ${Math.round((ms % 60_000) / 1000)}s`
}

export function number(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString()
}

export function sum(record: Record<string, number> | undefined): number {
  return Object.values(record ?? {}).reduce((a, b) => a + b, 0)
}

/** "a-slug-like-this" from free text, matching the server's slugify closely enough to preview. */
export function slugify(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)
}

export function initials(name: string | null | undefined, fallback = "?"): string {
  if (!name) return fallback
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || fallback
}
