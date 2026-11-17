import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * **The sizing helpers write nothing** (5L-B2; Addendum B §6: "the panel writes nothing; an alert, not the panel, records
 * what happened" — and §1.1: the assistant never trades). Held where it can be held: by what this folder's source may
 * name at all, in the style of `shared/live-guard/two-risk-measures.test.ts`. The panel itself left the day status with
 * UX-10A item 4 (D-1015); what stays here — the gate row, the caps' words, the answer the plan form and «افزودن بعدی»
 * read — is held to the same rule.
 *
 * No request of its own, no storage, no draft, no card or account API. A line added here that needs one of these is a
 * line that makes these helpers something else, and that is a ruling.
 *
 * Red-proofs, each run against this file alone (three, at the time of the panel): `localStorage` named in the panel; a
 * `fetch(` there; an import of the cards' API — each turned the case below red.
 */
const FOLDER = join(import.meta.dirname, '.')

function sourcesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return sourcesUnder(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

/** Anything that sends, stores or remembers: a request, the browser's storage, a draft, a feature's API module. */
const WRITES = /\bfetch\s*\(|\bhc\s*<|\$post|\$put|\$patch|\$delete|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|useDraft|\/api\.ts['"]/

describe('the sizing helpers', () => {
  it('names nothing that sends, stores or remembers', () => {
    const sources = sourcesUnder(FOLDER)
    expect(sources.length).toBeGreaterThanOrEqual(5)
    expect(sources.filter((path) => WRITES.test(readFileSync(path, 'utf8')))).toEqual([])
  })
})
