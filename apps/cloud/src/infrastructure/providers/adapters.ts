import { assertSafeProviderUrl } from './url-guard'
import { ProviderError, type CompletionRequest, type CompletionResult, type ModelProviderAdapter, type ProviderConnection } from './types'

const DEFAULT_BASE: Partial<Record<ProviderConnection['type'], string>> = {
  OPENAI: 'https://api.openai.com/v1',
  ANTHROPIC: 'https://api.anthropic.com',
}

async function call(url: string, init: RequestInit & { timeoutMs: number; signal?: AbortSignal }): Promise<unknown> {
  await assertSafeProviderUrl(url)
  const timeout = AbortSignal.timeout(init.timeoutMs)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  let res: Response
  try {
    res = await fetch(url, { ...init, signal, redirect: 'manual' })
  } catch (err) {
    const e = err as Error
    if (e.name === 'TimeoutError') throw new ProviderError('Provider request timed out', true)
    if (e.name === 'AbortError') throw new ProviderError('Provider request was cancelled', false)
    throw new ProviderError(`Provider unreachable: ${e.message}`, true)
  }
  if (res.status >= 300 && res.status < 400) throw new ProviderError('Provider attempted a redirect; refusing to follow', false, res.status)
  const text = await res.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }
  if (!res.ok) {
    const msg = (body as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${res.status}`
    // Never echo request headers (credentials). Provider messages are truncated.
    throw new ProviderError(`Provider error: ${String(msg).slice(0, 300)}`, res.status === 429 || res.status >= 500, res.status)
  }
  return body
}

class OpenAICompatibleAdapter implements ModelProviderAdapter {
  constructor(private c: ProviderConnection) {}
  private base() {
    const b = this.c.baseUrl ?? DEFAULT_BASE[this.c.type]
    if (!b) throw new ProviderError('Provider base URL is not configured', false)
    return b.replace(/\/+$/, '')
  }
  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.c.type === 'AZURE_OPENAI') {
      if (this.c.apiKey) h['api-key'] = this.c.apiKey
    } else if (this.c.apiKey) h.Authorization = `Bearer ${this.c.apiKey}`
    return h
  }
  private chatUrl(model: string) {
    if (this.c.type === 'AZURE_OPENAI') {
      const v = this.c.options?.apiVersion ?? '2024-10-21'
      return `${this.base()}/openai/deployments/${encodeURIComponent(model)}/chat/completions?api-version=${encodeURIComponent(v)}`
    }
    return `${this.base()}/chat/completions`
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const messages = [...(req.system ? [{ role: 'system', content: req.system }] : []), ...req.messages]
    const body = (await call(this.chatUrl(req.model), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ model: req.model, messages, max_tokens: req.maxTokens, temperature: req.temperature ?? 0.2 }),
      timeoutMs: req.timeoutMs,
      signal: req.signal,
    })) as { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }
    const choice = body?.choices?.[0]
    if (!choice || typeof choice.message?.content !== 'string') throw new ProviderError('Provider returned no completion', true)
    return { text: choice.message.content, promptTokens: body.usage?.prompt_tokens ?? 0, completionTokens: body.usage?.completion_tokens ?? 0, finishReason: choice.finish_reason ?? null }
  }
  async check(timeoutMs: number) {
    if (this.c.type === 'AZURE_OPENAI') return { models: [] }
    const body = (await call(`${this.base()}/models`, { method: 'GET', headers: this.headers(), timeoutMs })) as { data?: { id: string }[] }
    return { models: (body?.data ?? []).map((m) => m.id).filter((x) => typeof x === 'string').slice(0, 200) }
  }
}

class AnthropicAdapter implements ModelProviderAdapter {
  constructor(private c: ProviderConnection) {}
  private base() {
    return (this.c.baseUrl ?? DEFAULT_BASE.ANTHROPIC!).replace(/\/+$/, '')
  }
  private headers() {
    return { 'Content-Type': 'application/json', 'x-api-key': this.c.apiKey ?? '', 'anthropic-version': '2023-06-01' }
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const body = (await call(`${this.base()}/v1/messages`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ model: req.model, system: req.system, messages: req.messages, max_tokens: req.maxTokens, temperature: req.temperature ?? 0.2 }),
      timeoutMs: req.timeoutMs,
      signal: req.signal,
    })) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; stop_reason?: string }
    const text = (body?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
    if (!body?.content) throw new ProviderError('Provider returned no completion', true)
    return { text, promptTokens: body.usage?.input_tokens ?? 0, completionTokens: body.usage?.output_tokens ?? 0, finishReason: body.stop_reason ?? null }
  }
  async check(timeoutMs: number) {
    const body = (await call(`${this.base()}/v1/models`, { method: 'GET', headers: this.headers(), timeoutMs })) as { data?: { id: string }[] }
    return { models: (body?.data ?? []).map((m) => m.id).slice(0, 200) }
  }
}

/** Factory: adding a provider means adding one adapter class and one case here. */
export function createAdapter(c: ProviderConnection): ModelProviderAdapter {
  switch (c.type) {
    case 'ANTHROPIC':
      return new AnthropicAdapter(c)
    case 'OPENAI':
    case 'AZURE_OPENAI':
    case 'OPENAI_COMPATIBLE':
      return new OpenAICompatibleAdapter(c)
    case 'OLLAMA':
      // Ollama exposes an OpenAI-compatible API under /v1.
      return new OpenAICompatibleAdapter({ ...c, baseUrl: c.baseUrl ? `${c.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1` : null })
  }
}
