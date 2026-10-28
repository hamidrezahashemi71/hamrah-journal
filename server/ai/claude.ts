import Anthropic from '@anthropic-ai/sdk'

import { chargedOutput, type AiClient, type AiFailure, type AiRequest, type AiTurn } from './client.ts'

/**
 * **`AiClient` through the official SDK** (`@anthropic-ai/sdk`, AI-1A, D-798). It replaced writing the event-stream
 * parsing and the status mapping by hand.
 *
 * - **Never retried** (`maxRetries: 0`): a call he did not make twice is never spent twice.
 * - **The model's own defaults**: no thinking or effort setting and no refusal fallback — scope-warden cut both, as
 *   they change the spend and who answers.
 * - The key arrives per call, read from `secrets/` that moment, so a key he replaces is used at once.
 * - Tokens are counted from the stream's own events; a call that fails after it started is charged its whole
 *   `max_tokens`, since the output is counted only in the last event (`chargedOutput`).
 */
function failureOf(cause: unknown): AiFailure {
  if (cause instanceof Anthropic.APIError) {
    if (cause.status === 401 || cause.status === 403 || cause.type === 'authentication_error' || cause.type === 'permission_error') return 'KEY'
    if (cause.status === 402 || cause.type === 'billing_error') return 'CREDIT'
  }
  return 'OTHER'
}

function messagesOf(turns: readonly AiTurn[]): Anthropic.MessageParam[] {
  return turns.map((turn) => ({
    role: turn.role,
    content: turn.content.map((block): Anthropic.ContentBlockParam =>
      block.type === 'text'
        ? { type: 'text', text: block.text }
        : { type: 'image', source: { type: 'base64', media_type: block.mediaType, data: block.base64 } }),
  }))
}

const clientFor = (key: string): Anthropic => new Anthropic({ apiKey: key, maxRetries: 0 })

export function createClaudeClient(): AiClient {
  return {
    async countTokens(key, request: AiRequest) {
      try {
        const counted = await clientFor(key).messages.countTokens({ model: request.model, system: request.system, messages: messagesOf(request.turns) })
        return { ok: true, tokens: counted.input_tokens }
      } catch (cause: unknown) {
        return { ok: false, failure: failureOf(cause) }
      }
    },

    async stream(key, request, onText) {
      let text = ''
      let inputTokens = 0
      let outputTokens = 0
      let started = false
      let counted = false
      try {
        const stream = clientFor(key).messages.stream({
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.system,
          messages: messagesOf(request.turns),
        })
        for await (const event of stream) {
          if (event.type === 'message_start') { started = true; inputTokens = event.message.usage.input_tokens }
          else if (event.type === 'message_delta') { counted = true; outputTokens = event.usage.output_tokens }
          else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            text += event.delta.text
            onText(event.delta.text)
          }
        }
        return { ok: true, text, inputTokens, outputTokens }
      } catch (cause: unknown) {
        return { ok: false, failure: failureOf(cause), text, inputTokens, outputTokens: chargedOutput({ started, counted, outputTokens, maxTokens: request.maxTokens }) }
      }
    },
  }
}
