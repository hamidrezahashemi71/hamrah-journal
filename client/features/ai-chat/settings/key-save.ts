import { AiKeyInputSchema, type AiKeyInput, type AiKeyStatus } from '../../../../shared/ai/key.ts'

/**
 * **What saving the key came to — one name per failure** (AI-1B item 00, D-804; owner 2026-10-28 23:11). The form said
 * one sentence for three failures: a key the page would not send, an old server without the route (404), and a write
 * `data/secrets/` refused. Each is now its own outcome and its own line. Pure, so every line is a test.
 */
export type KeySaveOutcome =
  | { readonly state: 'saved'; readonly status: AiKeyStatus }
  | { readonly state: 'format' }
  | { readonly state: 'date' }
  | { readonly state: 'secrets' }
  | { readonly state: 'server'; readonly code: number }
  | { readonly state: 'unreachable' }

export type KeyRefusal = Exclude<KeySaveOutcome, { readonly state: 'saved' }>

/** The page's own check before anything is sent: the key's shape first, then the date. */
export function keyInputOf(key: string, expiresOn: string): { readonly ok: true; readonly input: AiKeyInput } | { readonly ok: false; readonly refused: KeyRefusal } {
  const parsed = AiKeyInputSchema.safeParse({ key, expires_on: expiresOn })
  if (parsed.success) return { ok: true, input: parsed.data }
  const keyWrong = parsed.error.issues.some((issue) => issue.path[0] === 'key')
  return { ok: false, refused: { state: keyWrong ? 'format' : 'date' } }
}

export interface KeyWords {
  readonly keyFormat: string
  readonly keyDate: string
  readonly keySecrets: string
  readonly keyServer: (code: number | null) => string
}

export function keyRefusalText(refused: KeyRefusal, words: KeyWords): string {
  switch (refused.state) {
    case 'format': return words.keyFormat
    case 'date': return words.keyDate
    case 'secrets': return words.keySecrets
    case 'server': return words.keyServer(refused.code)
    case 'unreachable': return words.keyServer(null)
  }
}
