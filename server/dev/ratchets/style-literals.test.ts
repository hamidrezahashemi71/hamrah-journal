import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { hitsIn, isProductSource, scanCore, STYLE_LITERALS, type StyleLiteral } from './style-literals.ts'

/**
 * **C14 as a ratchet: no new style literal in core** (MOD-0, D-1055; the spec's §2: "after that the count may only fall").
 *
 * `style-literals.baseline.json` holds every (file, literal) the scan found in core on 2026-11-21 at `bed0a0fe`, with its
 * count and its class — `style` (his method written into core: it moves to the style pack or its module) or `legitimate`
 * (it stays: test data in a file not named as a test, the restore of his backups from before 0027 and 0029, one format
 * example in a message). The reasons are in `docs/history/MOD-0_BASELINE.md`.
 *
 * Fails: a (file, literal) in core with more hits than recorded, or one not recorded at all. A new hit that is truly
 * legitimate is admitted by a `legitimate` row — its reason in the table, visible in the diff. **A `style` row is never
 * added or raised**: `RECORDED_ON_MOD0` caps each literal's style hits at the day's count (D-141's shape; it cannot see
 * an edit to these numbers themselves). A count that falls passes; lower its row when you take a literal out.
 */
const RECORDED_ON_MOD0: Readonly<Record<StyleLiteral, number>> = { sp2l: 53, '09:30': 11, xauusd: 0, fenefx: 0, alpari: 0, blsh: 27, tehran: 6 }

const BaselineSchema = z.strictObject({
  recorded: z.string(),
  rows: z.array(z.strictObject({
    file: z.string(),
    literal: z.enum(STYLE_LITERALS),
    count: z.number().int().positive(),
    class: z.enum(['style', 'legitimate']),
  })),
})
const BASELINE = BaselineSchema.parse(JSON.parse(readFileSync(new URL('./style-literals.baseline.json', import.meta.url), 'utf8')))
const keyOf = (row: { readonly file: string; readonly literal: string }): string => `${row.file} · ${row.literal}`

describe('the scan reads code, never a comment', () => {
  const count = (source: string, file = 'x.ts'): number => hitsIn(file, source).length

  it('counts identifiers, strings, templates, regular expressions and JSX text — in any case', () => {
    expect(count("const a = 'SP2L'")).toBe(1)
    expect(count('const sp2lStop = 1')).toBe(1)
    expect(count('const a = `at ${b} 09:30`')).toBe(1)
    expect(count('const a = `${b}XAUUSD${c}tail`')).toBe(1)
    expect(count('const a = /fenefx/')).toBe(1)
    expect(count('const a = <p>Alpari and BLSH</p>', 'x.tsx')).toBe(2)
    expect(count("import { x } from '../sp2l/bars.ts'")).toBe(1)
    expect(count("const a = 'sp2l sp2l'")).toBe(2)
  })

  it('never counts a comment', () => {
    expect(count('// SP2L at 09:30 on XAUUSD, Tehran\nconst a = 1')).toBe(0)
    expect(count('/** BLSH, FeneFX, Alpari */\nexport const a = 1')).toBe(0)
    expect(count('const a = <p>{/* sp2l */}</p>', 'x.tsx')).toBe(0)
  })

  it('leaves tests, fixtures and test support out', () => {
    expect(isProductSource('server/a.test.ts')).toBe(false)
    expect(isProductSource('server/a.integration.test.ts')).toBe(false)
    expect(isProductSource('shared/breakout/fixtures/day.ts')).toBe(false)
    expect(isProductSource('server/test-support/temp-db.ts')).toBe(false)
    expect(isProductSource('server/repository/cards.ts')).toBe(true)
  })
})

describe('C14 in core', () => {
  it('finds no style literal the baseline does not hold', () => {
    const recorded = new Map(BASELINE.rows.map((row) => [keyOf(row), row]))
    const failures: string[] = []
    for (const found of scanCore()) {
      const row = recorded.get(keyOf(found))
      const lines = found.lines.join(', ')
      if (row === undefined) failures.push(`NEW  ${keyOf(found)} ×${String(found.lines.length)} (line ${lines}) — a style literal belongs to a module or the style pack, not core`)
      else if (found.lines.length > row.count) failures.push(`MORE ${keyOf(found)}: ${String(found.lines.length)} now, ${String(row.count)} recorded (line ${lines})`)
    }
    expect(failures).toEqual([])
  }, 60_000)

  it('never holds more style hits for a literal than MOD-0 recorded', () => {
    for (const literal of STYLE_LITERALS) {
      const style = BASELINE.rows.filter((row) => row.literal === literal && row.class === 'style').reduce((sum, row) => sum + row.count, 0)
      expect(style, literal).toBeLessThanOrEqual(RECORDED_ON_MOD0[literal])
    }
  })

  it('records each (file, literal) once', () => {
    const keys = BASELINE.rows.map(keyOf)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
