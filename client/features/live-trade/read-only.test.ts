import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * **An open #trade's live lines write nothing** (FIELD-1B, D-578 … D-581; ADDENDUM_live_quotes.md §3: a live quote is
 * never a stored fact). Held where it can be held: by what this folder's source may name at all, as the sizing
 * panel's `read-only.test.ts` holds it.
 *
 * Two reads and one preference, each in one file and nowhere else: the position (`liveApi.ts`, a GET), the quote (the
 * calculator's own `readQuote`) and the interval, a preference of this browser (`quoteInterval.ts`, D-145). No other
 * request, no write method, no draft, no card or account API — so no card, result, leg or guard row can be written from
 * here. The e2e (`live-trade.spec.ts`) holds the same from the other side: no request but a GET while it runs.
 *
 * Red-proofs, each run against this file alone (four): a `$put` in `liveApi.ts`; `localStorage` in `LiveTrade.tsx`; an
 * import of the cards' API in `NextAddBlock.tsx`; `useDraft` in `nextAdd.ts` — each turned a case below red.
 */
const FOLDER = join(import.meta.dirname, '.')

function sourcesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return sourcesUnder(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

/** Anything that writes, whichever file it is in. */
const WRITES = /\$post|\$put|\$patch|\$delete|XMLHttpRequest|sendBeacon|sessionStorage|indexedDB|document\.cookie|useDraft|\/api\.ts['"]|method:\s*['"](?:POST|PUT|PATCH|DELETE)/
/** A request at all: the one read this folder makes of its own. */
const REQUEST = /\bfetch\s*\(|\bhc\s*</
const STORAGE = /localStorage/

describe('the live lines', () => {
  const sources = sourcesUnder(FOLDER)
  const naming = (pattern: RegExp): string[] => sources.filter((path) => pattern.test(readFileSync(path, 'utf8'))).map((path) => basename(path))

  it('name nothing that writes', () => {
    expect(sources.length).toBeGreaterThanOrEqual(10)
    expect(naming(WRITES)).toEqual([])
  })

  it('make one request of their own — the position, a GET — and keep one preference', () => {
    expect(naming(REQUEST)).toEqual(['liveApi.ts'])
    expect(readFileSync(join(FOLDER, 'liveApi.ts'), 'utf8')).toMatch(/\.\$get\(/)
    expect(naming(STORAGE)).toEqual(['quoteInterval.ts'])
  })
})
