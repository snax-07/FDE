/**
 * Minimal in-process metrics registry with Prometheus text exposition.
 * Deliberately dependency-free; swap for prom-client/OpenTelemetry later
 * without touching call sites (`metrics.inc/observe/set`).
 */
type Labels = Record<string, string | number>

const BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000]

function key(labels: Labels = {}): string {
  return Object.keys(labels)
    .sort()
    .map((k) => `${k}="${String(labels[k]).replace(/["\\\n]/g, '_')}"`)
    .join(',')
}

class Registry {
  private counters = new Map<string, Map<string, number>>()
  private gauges = new Map<string, Map<string, number>>()
  private histos = new Map<string, Map<string, { buckets: number[]; sum: number; count: number }>>()
  private help = new Map<string, string>()

  describe(name: string, help: string) {
    this.help.set(name, help)
  }

  inc(name: string, labels?: Labels, by = 1) {
    const m = this.counters.get(name) ?? new Map()
    const k = key(labels)
    m.set(k, (m.get(k) ?? 0) + by)
    this.counters.set(name, m)
  }

  set(name: string, value: number, labels?: Labels) {
    const m = this.gauges.get(name) ?? new Map()
    m.set(key(labels), value)
    this.gauges.set(name, m)
  }

  observe(name: string, valueMs: number, labels?: Labels) {
    const m = this.histos.get(name) ?? new Map()
    const k = key(labels)
    const h = m.get(k) ?? { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 }
    BUCKETS.forEach((b, i) => {
      if (valueMs <= b) h.buckets[i]++
    })
    h.sum += valueMs
    h.count++
    m.set(k, h)
    this.histos.set(name, m)
  }

  snapshot() {
    const counters: Record<string, Record<string, number>> = {}
    for (const [n, m] of this.counters) counters[n] = Object.fromEntries(m)
    return { counters }
  }

  render(): string {
    const lines: string[] = []
    const head = (n: string, type: string) => {
      if (this.help.has(n)) lines.push(`# HELP ${n} ${this.help.get(n)}`)
      lines.push(`# TYPE ${n} ${type}`)
    }
    for (const [n, m] of this.counters) {
      head(n, 'counter')
      for (const [k, v] of m) lines.push(`${n}${k ? `{${k}}` : ''} ${v}`)
    }
    for (const [n, m] of this.gauges) {
      head(n, 'gauge')
      for (const [k, v] of m) lines.push(`${n}${k ? `{${k}}` : ''} ${v}`)
    }
    for (const [n, m] of this.histos) {
      head(n, 'histogram')
      for (const [k, h] of m) {
        const pre = k ? `${k},` : ''
        BUCKETS.forEach((b, i) => lines.push(`${n}_bucket{${pre}le="${b}"} ${h.buckets[i]}`))
        lines.push(`${n}_bucket{${pre}le="+Inf"} ${h.count}`)
        lines.push(`${n}_sum${k ? `{${k}}` : ''} ${h.sum}`)
        lines.push(`${n}_count${k ? `{${k}}` : ''} ${h.count}`)
      }
    }
    return `${lines.join('\n')}\n`
  }

  reset() {
    this.counters.clear()
    this.gauges.clear()
    this.histos.clear()
  }
}

export const metrics = new Registry()
metrics.describe('http_requests_total', 'HTTP requests by method, route and status class')
metrics.describe('http_request_duration_ms', 'HTTP request latency in milliseconds')
metrics.describe('http_errors_total', 'HTTP 5xx errors')
metrics.describe('auth_events_total', 'Authentication outcomes')
metrics.describe('security_events_total', 'Security-relevant rejections (csrf, replay, forged identity, rate limit)')
metrics.describe('jobs_processed_total', 'Background jobs processed by type and outcome')
metrics.describe('job_duration_ms', 'Background job duration in milliseconds')
metrics.describe('agent_runs_total', 'Agent runs by terminal status')
metrics.describe('agent_run_duration_ms', 'Agent run duration in milliseconds')
metrics.describe('provider_calls_total', 'Model provider calls by type and outcome')
