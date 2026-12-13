import { api } from "@/lib/api/client"
import { tenantPath } from "@/features/shared/types"
import type { Provider, ProviderInput, ProviderTestResult } from "./types"

export type SecretMeta = {
  id: string
  name: string
  description: string | null
  status: string
  encryptionKeyVersion: number
  createdAt: string
  rotatedAt: string | null
  _count: { modelProviders: number }
}

export const providersApi = {
  list: (t: string): Promise<Provider[]> => api<Provider[]>(`${tenantPath(t)}/providers`),

  create: (t: string, body: ProviderInput): Promise<Provider> =>
    api<Provider>(`${tenantPath(t)}/providers`, { method: "POST", body }),

  update: (t: string, id: string, body: ProviderInput): Promise<Provider> =>
    api<Provider>(`${tenantPath(t)}/providers/${id}`, { method: "PATCH", body }),

  remove: (t: string, id: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/providers/${id}`, { method: "DELETE" }),

  /** Live call against the provider. Also resets the circuit breaker on success. */
  test: (t: string, id: string): Promise<ProviderTestResult> =>
    api<ProviderTestResult>(`${tenantPath(t)}/providers/${id}/test`, { method: "POST" }),

  /** Metadata only — a secret's value is never returned by the API. */
  secrets: (t: string): Promise<SecretMeta[]> => api<SecretMeta[]>(`${tenantPath(t)}/secrets`),
}
