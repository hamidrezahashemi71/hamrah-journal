import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { TOKEN } from '../../shared/executor/protocol.ts'

/**
 * **The token shared with `HamrahExecutor`** (EXEC-1 item 7, spec §5; C2: no secrets in the DB) — in
 * `<data root>/secrets/executor.json` alone, the way Telegram's token is (D-553): no backup, restore or export carries
 * it, because each of those writes only what it names. It goes into the request files' `token=` line and nowhere else;
 * what the page sees is whether one is set and its last four characters.
 *
 * A file of its own rather than Telegram's store made generic (D-707): that store is bound to Telegram's settings and
 * its `remove` is a named caller of `permanent-delete.test.ts`. This one never removes — a new token replaces the old.
 */
export const EXECUTOR_TOKEN_FILE = 'executor.json'

const StoredSchema = z.strictObject({ token: z.string().regex(TOKEN) })

export interface ExecutorTokenStore {
  read(): string | null
  write(token: string): void
}

export function createExecutorTokenStore(secretsRoot: string, report: (cause: unknown) => void = console.error): ExecutorTokenStore {
  const file = path.join(secretsRoot, EXECUTOR_TOKEN_FILE)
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
      let parsed: z.ZodSafeParseResult<z.infer<typeof StoredSchema>>
      try {
        parsed = StoredSchema.safeParse(JSON.parse(text))
      } catch {
        parsed = StoredSchema.safeParse(null)
      }
      if (parsed.success) return parsed.data.token
      if (!reported) report(new Error(`[executor] ${file} is not a token this journal can read; nothing is sent until it is saved again`))
      reported = true
      return null
    },
    write(token) {
      fs.mkdirSync(secretsRoot, { recursive: true })
      // Whole or not at all: written beside, then renamed over — a crash never leaves half a secret behind.
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify(StoredSchema.parse({ token }), null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(temporary, file)
      reported = false
    },
  }
}
