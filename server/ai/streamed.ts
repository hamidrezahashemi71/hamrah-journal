import type { AiClient, AiRequest, AiResult } from './client.ts'

/**
 * **One whole-answer call, never thrown** (AI-1B M5, D-808; shared by the morning card and the evening draft, AI-1C): a
 * client that throws instead of answering `ok: false` is charged as one that started and never counted — the input it
 * was asked with and its whole `max_tokens` (D-798's rule: over, never under).
 */
export async function streamedWhole(client: AiClient, key: string, request: AiRequest & { readonly maxTokens: number }, inputTokens: number): Promise<AiResult> {
  try {
    return await client.stream(key, request, () => undefined)
  } catch (cause: unknown) {
    console.error(cause)
    return { ok: false, failure: 'OTHER', text: '', inputTokens, outputTokens: request.maxTokens }
  }
}
