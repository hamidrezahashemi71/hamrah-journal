/**
 * **The one door to Claude** (AI-1A, D-798) — a port, so the tests never spend: `claude.ts` is the real one, built on the
 * official SDK; the tests hand the routes a fake that answers what they script. Everything here is plain data; no SDK
 * type crosses this line, so nothing above it changes if the SDK does.
 */
export type AiImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'

export type AiBlock =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image'; readonly mediaType: AiImageType; readonly base64: string }

export interface AiTurn {
  readonly role: 'user' | 'assistant'
  readonly content: readonly AiBlock[]
}

export interface AiRequest {
  readonly model: string
  readonly system: string
  readonly turns: readonly AiTurn[]
}

/** Why a call did not answer: the key refused (401/403), the credit spent (402), or anything else. */
export type AiFailure = 'KEY' | 'CREDIT' | 'OTHER'

/** What a call came to — its tokens as the API counted them, a failed call's too: what was spent is spent. */
export type AiResult =
  | { readonly ok: true; readonly text: string; readonly inputTokens: number; readonly outputTokens: number }
  | { readonly ok: false; readonly failure: AiFailure; readonly text: string; readonly inputTokens: number; readonly outputTokens: number }

/**
 * **What a call that stopped early is charged** (D-798; `data-integrity-reviewer`, AI-1A S1). The API counts the output
 * once, in the stream's last event: a call that started (`message_start`, so the input is billed) and never reached
 * that event has spent an unknown part of its `max_tokens`. It is charged all of them — over, never under: the meter
 * is a hard stop, and an undercount is the one error that lets it be passed. A call that never started spent nothing.
 */
export function chargedOutput(seen: { readonly started: boolean; readonly counted: boolean; readonly outputTokens: number; readonly maxTokens: number }): number {
  if (!seen.started || seen.counted) return seen.outputTokens
  return seen.maxTokens
}

export interface AiClient {
  /** The request's input size, as the API counts it — free, and asked before every call (the budget's hard stop). */
  countTokens(key: string, request: AiRequest): Promise<{ readonly ok: true; readonly tokens: number } | { readonly ok: false; readonly failure: AiFailure }>
  /** One answer, streamed: `onText` gets each piece as it arrives. Never retried. */
  stream(key: string, request: AiRequest & { readonly maxTokens: number }, onText: (piece: string) => void): Promise<AiResult>
}
