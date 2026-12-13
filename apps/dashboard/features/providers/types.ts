export type ProviderType = "OPENAI" | "ANTHROPIC" | "AZURE_OPENAI" | "OPENAI_COMPATIBLE" | "OLLAMA"
export type ProviderStatus = "UNVERIFIED" | "HEALTHY" | "FAILING"

export type Provider = {
  id: string
  name: string
  type: ProviderType
  baseUrl: string | null
  defaultModel: string
  models: string[]
  isEnabled: boolean
  isDefault: boolean
  status: ProviderStatus
  timeoutMs: number
  lastCheckedAt: string | null
  lastError: string | null
  /** While this is in the future the breaker is open and runs are deferred. */
  circuitOpenUntil: string | null
  hasCredential: boolean
  credentialPreview: string | null
  credentialRotatedAt: string | null
}

export type ProviderInput = {
  name: string
  type?: ProviderType
  baseUrl?: string | null
  /** Write-only. The server encrypts it and never sends it back. */
  apiKey?: string
  defaultModel?: string
  models?: string[]
  timeoutMs?: number
  isDefault?: boolean
  isEnabled?: boolean
}

export type ProviderTestResult = {
  ok: boolean
  latencyMs: number
  models?: string[]
  error?: string
}

/** Which types the API insists on a key or a base URL for. */
export const PROVIDER_NEEDS_KEY: ReadonlySet<ProviderType> = new Set<ProviderType>([
  "OPENAI",
  "ANTHROPIC",
  "AZURE_OPENAI",
])
export const PROVIDER_NEEDS_URL: ReadonlySet<ProviderType> = new Set<ProviderType>([
  "AZURE_OPENAI",
  "OPENAI_COMPATIBLE",
  "OLLAMA",
])

export const isCircuitOpen = (p: Pick<Provider, "circuitOpenUntil">) =>
  Boolean(p.circuitOpenUntil && new Date(p.circuitOpenUntil) > new Date())
