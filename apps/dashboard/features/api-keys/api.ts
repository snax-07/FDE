import { api } from "@/lib/api/client"
import { tenantPath } from "@/features/shared/types"
import type { ApiKey, CreateApiKeyInput, CreatedApiKey } from "./types"

export const apiKeysApi = {
  list: (t: string): Promise<ApiKey[]> => api<ApiKey[]>(`${tenantPath(t)}/api-keys`),

  /** The response carries `key` once. There is no way to read it later. */
  create: (t: string, body: CreateApiKeyInput): Promise<CreatedApiKey> =>
    api<CreatedApiKey>(`${tenantPath(t)}/api-keys`, { method: "POST", body }),

  revoke: (t: string, id: string): Promise<void> =>
    api<void>(`${tenantPath(t)}/api-keys/${id}`, { method: "DELETE" }),
}
