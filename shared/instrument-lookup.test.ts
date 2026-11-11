import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from './source-files.ts'

/**
 * **One place finds an instrument by its symbol: `definitionFor`** (INSTR-1, migration 0027).
 *
 * A definition is one account's since 0027, and the same symbol may be defined twice in a journal at two scales.
 * `instruments.find((row) => row.symbol === symbol)` over a list that happens to span two accounts prices a card with
 * whichever broker's row came first — silently, by a factor of ten. `definitionFor` refuses such a list by throwing,
 * so the rule is not "be careful with the list", it is "there is no second lookup".
 *
 * Banned, in every non-test file under `client/`, `server/` and `shared/` but `shared/instrument-definition.ts`: a
 * `.find(` whose callback compares a `.symbol`, on something named like an instrument — the list it is called on, or
 * the callback's own parameter.
 *
 * What this cannot see, said plainly: a list of instruments under another name searched through a parameter under
 * another name (`rows.find((row) => row.symbol === symbol)`), and a lookup that is not a `.find` — a `Map` keyed by
 * symbol, a loop. It reads text, not types. Tests are not scanned: a test picking a row out of an answer prices nothing.
 */
const ALLOWED = 'shared/instrument-definition.ts'
const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path)
const SOURCE = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter((path) => !isTest(path) && path !== ALLOWED)

/** Each `.find(…)` in the text that looks up an instrument by symbol, as the line it starts on. */
function lookupsIn(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(/\.find\(/g)) {
    const open = match.index + match[0].length - 1
    let depth = 0
    let close = open
    for (; close < text.length; close += 1) {
      if (text[close] === '(') depth += 1
      if (text[close] === ')') depth -= 1
      if (depth === 0) break
    }
    const callback = text.slice(open + 1, close)
    const comparesSymbol = /\.symbol\s*[!=]==?|[!=]==?\s*[\w$.?]*\.symbol\b/.test(callback)
    const receiver = /([\w$.?!]+)(?:\([^()]*\))?\s*$/.exec(text.slice(0, match.index))?.[1] ?? ''
    const parameter = /^\s*\(?\s*([\w$]+)/.exec(callback)?.[1] ?? ''
    if (comparesSymbol && /instrument/i.test(`${receiver} ${parameter}`)) found.push(text.slice(text.lastIndexOf('\n', match.index) + 1, close + 1).trim())
  }
  return found
}

describe('an instrument is found by its symbol in one place', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans real files', () => {
    // §7: a guard whose walk found nothing would pass everything.
    expect(SOURCE.length).toBeGreaterThan(100)
    expect(SOURCE).toContain('shared/trade-fill.ts')
    expect(SOURCE).not.toContain(ALLOWED)
  }, 60_000)

  it('fires on the lookups it bans, and not on the ones it does not', () => {
    expect(lookupsIn('const row = instruments.find((instrument) => instrument.symbol === deal.symbol)')).toHaveLength(1)
    expect(lookupsIn('return listInstruments(db, id).find((row) => row.symbol === symbol) ?? null')).toHaveLength(1)
    expect(lookupsIn('props.instruments\n    .find((one) => symbol === one.symbol)')).toHaveLength(1)
    expect(lookupsIn('rows.find((instrument) => instrument.symbol !== other)')).toHaveLength(1)
    // The allowed file's own line fires, which is why it is the one exemption.
    expect(lookupsIn(readFileSync(join(ROOT, ALLOWED), 'utf8'))).toEqual(['return instruments.find((row) => row.symbol === symbol)'])
    // Not a lookup of an instrument: another list found by an instrument's symbol, an instrument found by something else.
    expect(lookupsIn('deals.find((deal) => deal.symbol === instrument.symbol)')).toEqual([])
    expect(lookupsIn('instruments.find((row) => row.price_scale === scale)')).toEqual([])
    expect(lookupsIn('definitionFor(instruments, card.symbol)')).toEqual([])
  })

  it('no file but shared/instrument-definition.ts finds an instrument by its symbol — use definitionFor', () => {
    const found = SOURCE.flatMap((path) => lookupsIn(readFileSync(join(ROOT, path), 'utf8')).map((line) => `${path}: ${line}`))
    expect(found).toEqual([])
  }, 60_000)
})
