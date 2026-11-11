import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from './source-files.ts'

/**
 * **«کانتکست» became «ساختار» — in words only** (SMB7-B, the owner's SMB7 ruling 5a, D-934).
 *
 * What the journal called «کانتکست» — CTX-1's call of the day (صعودی / نزولی / رنج) and PLAN-3's weight rows — is
 * «ساختار» on every screen, in Telegram's text and in the morning card. «کانتکست» now names one thing: a #trade's five
 * questions after it opens, a part of the structure — so their own locale is the one place the word may stand.
 *
 * Comments are left out of the scan: a comment that records the change («کانتکست» → «ساختار») is history, not copy.
 * A string written after a `//` inside it would be missed — this guard can only fail on a word that is there.
 *
 * **And the rename is words only**: the table, the column and the alert's id are pinned exactly as they were, so a
 * rename of the identifiers — churn with no value to him — fails here.
 *
 * Red-proof, against this file alone: «کانتکست» put back into `day-context/locale/fa.ts`'s `title` — the scan named
 * it; `R25` renamed `R25b` in the live guard's Farsi — the id test failed.
 */

const OLD_WORD = 'کانتکست'
const NEW_WORD = 'ساختار'

/** The five questions' own words — «کانتکست این معامله» is the sub-concept, by the same ruling — the tests that read them, and this. */
const MAY_SAY_CONTEXT = new Set([
  'client/features/trade-context/locale/fa.ts',
  'client/features/trade-context/flow.test.ts',
  'client/features/trade-context/context-render.test.ts',
  'shared/structure-rename.test.ts',
])

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const withoutComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1')

describe('«کانتکست» → «ساختار», words only', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is said nowhere but in the five questions’ own words', () => {
    const files = SCANNED_DIRECTORIES.flatMap(sourceFilesUnder).filter((path) => !MAY_SAY_CONTEXT.has(path))
    const saying = files.filter((path) => withoutComments(read(path)).includes(OLD_WORD))
    expect(saying).toEqual([])
  }, 60_000)

  it('says «ساختار» where the day header, the guard and the morning card said «کانتکست»', () => {
    expect(read('client/features/day-context/locale/fa.ts')).toContain(`title: '${NEW_WORD} روز'`)
    expect(read('server/domain/ai/morning-card.ts')).toContain(`'پیشنهاد ${NEW_WORD}: —'`)
  })

  it('keeps every identifier: the table, its column in the analytics, and the alert’s id', () => {
    expect(read('server/db/migrations/0033_day_contexts.sql')).toContain('CREATE TABLE day_contexts (')
    expect(read('server/repository/day-contexts.ts')).toContain('FROM day_contexts')
    expect(read('server/analytics/columns/trades.ts')).toContain("name: 'context_in_force'")
    const guard = withoutComments(read('client/features/live-guard/locale/fa.ts'))
    expect(guard).toMatch(new RegExp(`R25: \\(symbol: string[^]*?لات خلاف ${NEW_WORD} روز`))
  })
})
