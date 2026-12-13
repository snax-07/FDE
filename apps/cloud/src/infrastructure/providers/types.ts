import type { ModelProviderType } from '@prisma/client'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export type CompletionRequest = {
  model: string
  system?: string
  messages: ChatMessage[]
  maxTokens: number
  temperature?: number
  timeoutMs: number
  signal?: AbortSignal
}

export type CompletionResult = {
  text: string
  promptTokens: number
  completionTokens: number
  finishReason: string | null
}

export type ProviderConnection = {
  type: ModelProviderType
  baseUrl: string | null
  apiKey: string | null
  /** e.g. Azure api-version */
  options?: Record<string, string>
}

/** Errors carry whether retrying could help (rate limits / 5xx / network) or not (auth / bad request). */
export class ProviderError extends Error {
  constructor(message: string, public readonly retryable: boolean, public readonly status?: number) {
    super(message)
    this.name = 'ProviderError'
  }
}

export interface ModelProviderAdapter {
  complete(req: CompletionRequest): Promise<CompletionResult>
  /** Cheap authenticated call proving credentials + reachability. Returns available model ids when the API exposes them. */
  check(timeoutMs: number): Promise<{ models: string[] }>
}
