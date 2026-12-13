export type ApiKeyStatus = "ACTIVE" | "EXPIRED" | "REVOKED"

export type ApiKey = {
  id: string
  name: string
  /** Non-secret. Identifies the key in a list and in audit entries. */
  prefix: string
  scopes: string[]
  createdBy: { email: string; displayName: string | null }
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  status: ApiKeyStatus
}

/** The plaintext key, returned once at creation and never again. */
export type CreatedApiKey = ApiKey & { key: string }

export type CreateApiKeyInput = { name: string; scopes: string[]; expiresInDays: number }
