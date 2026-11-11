import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **A breakout snapshot is written once, filled once and stamped once — held by the source** (BRK-1, D-870; BRK-2, D-878;
 * no trigger, 0029's reason).
 *
 * Every statement in `server/` that rewrites a `breakout_snapshots` row — UPDATE, DELETE, INSERT OR REPLACE, REPLACE INTO,
 * an upsert's DO UPDATE — is refused, but two, both in `server/repository/breakout-snapshots.ts`: BRK-1's fill, only while
 * its `WHERE` names `brk_computed_at IS NULL`, and BRK-2's stamp, only while its `WHERE` names `brk_outcome IS NULL` on a
 * filled row. The cascades (the card's permanent delete, the account's) take rows by schema, not by statement.
 */
const TABLE = 'breakout_snapshots'
const REWRITE = new RegExp(`\\b(?:UPDATE\\s+(?:OR\\s+\\w+\\s+)?|DELETE\\s+FROM\\s+|INSERT\\s+OR\\s+REPLACE\\s+INTO\\s+|REPLACE\\s+INTO\\s+)${TABLE}\\b[^\`]*`, 'gi')
const UPSERT = new RegExp(`\\bINTO\\s+${TABLE}\\b[^;\`]*?\\bDO\\s+UPDATE\\b`, 'i')
const HOME = 'server/repository/breakout-snapshots.ts: '
const FILL = 'UPDATE breakout_snapshots SET ${sets} WHERE card_id = @card_id AND brk_computed_at IS NULL'
const STAMP = 'UPDATE breakout_snapshots SET brk_outcome = @brk_outcome, brk_outcome_at = @brk_outcome_at, brk_mfe_r_hundredths = @brk_mfe_r_hundredths, brk_atr_at_stamp_scaled = @brk_atr_at_stamp_scaled WHERE card_id = @card_id AND brk_outcome IS NULL AND brk_computed_at IS NOT NULL'

const rewritesIn = (source: string): string[] => [...source.matchAll(REWRITE)].map((match) => match[0].trim())

describe('breakout_snapshots is written once, filled once and stamped once', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has no rewrite of a row anywhere in server/ but the one fill of a pending row and the one stamp of an unstamped one', () => {
    const found = sourceFilesUnder('server').filter((path) => !path.includes('.test.')).flatMap((path) => {
      const source = readFileSync(join(ROOT, path), 'utf8')
      return [...rewritesIn(source).map((statement) => `${path}: ${statement}`), ...(UPSERT.test(source) ? [`${path}: an upsert`] : [])]
    })
    expect([...found].sort()).toEqual([`${HOME}${FILL}`, `${HOME}${STAMP}`].sort())
  }, 60_000)

  it.each([
    ['UPDATE breakout_snapshots SET brk_session = ?'], ['DELETE FROM breakout_snapshots WHERE card_id = ?'],
    ['INSERT OR REPLACE INTO breakout_snapshots (card_id) VALUES (?)'], ['REPLACE INTO breakout_snapshots (card_id) VALUES (?)'],
  ])('would see %s', (statement) => {
    expect(rewritesIn(`db.prepare(\`${statement}\`)`)).toHaveLength(1)
  })

  it('would see an upsert', () => {
    expect(UPSERT.test('INSERT INTO breakout_snapshots (card_id) VALUES (@card_id) ON CONFLICT (card_id) DO UPDATE SET brk_session = 1')).toBe(true)
  })
})
