import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../shared/source-files.ts'

/**
 * **The server reads the client's words in one place only** (WRAP-2 item 1, D-564). Telegram's lines are the day view's
 * own sentences, so `server/live/telegram-text.ts` imports the live-guard locale pair, `alertText` and `wordsFor` — pure
 * words and `createElement`, no DOM. That is a door, and this test keeps it the width of those three modules: any other
 * server file importing the client, or this one importing anything else of it, fails here first.
 */
const ALLOWED = new Map([
  ['server/live/telegram-text.ts', ['client/app/locale/words.ts', 'client/features/live-guard/alertText.ts', 'client/features/live-guard/locale/index.ts']],
])

const clientImports = (file: string): string[] => {
  const text = readFileSync(join(ROOT, file), 'utf8')
  return [...text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)]
    .map((match) => match[1] ?? '')
    .filter((specifier) => specifier.startsWith('.'))
    .map((specifier) => posix.join(posix.dirname(file), specifier))
    .filter((target) => target.startsWith('client/'))
}

describe('the server imports the client', () => {
  const files = sourceFilesUnder('server').filter((file) => !/\.test\.ts$/.test(file))

  it('only from telegram-text.ts, and only its three modules', () => {
    const found = new Map(files.map((file) => [file, clientImports(file)] as const).filter(([, targets]) => targets.length > 0))
    expect([...found.entries()].map(([file, targets]) => [file, [...targets].sort()])).toEqual([...ALLOWED.entries()])
  })
})
