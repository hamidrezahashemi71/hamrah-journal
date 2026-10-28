import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { AI_KEY } from '../../shared/ai/key.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'

/**
 * **The Anthropic Console key** (AI-1A, D-795) — in `<data root>/secrets/anthropic.json` alone, the way the executor's
 * and Telegram's tokens are (D-553, D-707): no backup, restore or export carries it, because each of those writes only
 * what it names. It goes into the API call's header and nowhere else — never a prompt, a log line, a row or an answer
 * to the page. The date it expires is kept beside it: it belongs to this key and no other (D-795).
 *
 * Entered only by him, in Settings → «حساب»; never seeded, never read from the environment. It never removes — a new
 * key replaces the old.
 */
export const AI_KEY_FILE = 'anthropic.json'

const StoredSchema = z.strictObject({ key: z.string().regex(AI_KEY), expires_on: LocalDaySchema })
export type StoredAiKey = z.infer<typeof StoredSchema>

export interface AiKeyStore {
  read(): StoredAiKey | null
  write(stored: StoredAiKey): void
}

export function createAiKeyStore(secretsRoot: string, report: (cause: unknown) => void = console.error): AiKeyStore {
  const file = path.join(secretsRoot, AI_KEY_FILE)
  let reported = false
  return {
    read() {
      let text: string
      try {
        text = fs.readFileSync(file, 'utf8')
      } catch (cause: unknown) {
        if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') return null
        throw cause
      }
      let parsed: z.ZodSafeParseResult<StoredAiKey>
      try {
        parsed = StoredSchema.safeParse(JSON.parse(text))
      } catch {
        parsed = StoredSchema.safeParse(null)
      }
      if (parsed.success) return parsed.data
      // The file's name only — never its text, which may hold the key.
      if (!reported) report(new Error(`[ai] ${file} is not a key this journal can read; «گفت‌وگو» stays off until it is saved again`))
      reported = true
      return null
    },
    write(stored) {
      fs.mkdirSync(secretsRoot, { recursive: true })
      // Whole or not at all: written beside, then renamed over — a crash never leaves half a secret behind.
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify(StoredSchema.parse(stored), null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(temporary, file)
      reported = false
    },
  }
}
