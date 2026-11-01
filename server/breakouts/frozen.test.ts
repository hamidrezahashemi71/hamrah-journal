import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **A breakout snapshot is written once and filled once — held by the source** (BRK-1, D-870; no trigger, 0029's reason).
 *
 * Every statement in `server/` that rewrites a `breakout_snapshots` row — UPDATE, DELETE, INSERT OR REPLACE, REPLACE INTO,
 * an upsert's DO UPDATE — is refused, but one: the fill in `server/repository/breakout-snapshots.ts`, and only while its
 * `WHERE` names `brk_computed_at IS NULL`. The cascades (the card's permanent delete, the account's) take rows by schema,
 * not by statement. BRK-2's stamp, when it comes, joins this list with its own `brk_outcome IS NULL`.
 */
const TABLE = 'breakout_snapshots'
const REWRITE = new RegExp(`\\b(?:UPDATE\\s+(?:OR\\s+\\w+\\s+)?|DELETE\\s+FROM\\s+|INSERT\\s+OR\\s+REPLACE\\s+INTO\\s+|REPLACE\\s+INTO\\s+)${TABLE}\\b[^\`]*`, 'gi')
const UPSERT = new RegExp(`\\bINTO\\s+${TABLE}\\b[^;\`]*?\\bDO\\s+UPDATE\\b`, 'i')
const FILL = /^UPDATE breakout_snapshots SET \$\{sets\} WHERE card_id = @card_id AND brk_computed_at IS NULL$/

const rewritesIn = (source: string): string[] => [...source.matchAll(REWRITE)].map((match) => match[0].trim())

describe('breakout_snapshots is written once and filled once', () => {
  it('has no rewrite of a row anywhere in server/ but the one fill, and that only of a pending row', () => {
    const found = sourceFilesUnder('server').filter((path) => !path.includes('.test.')).flatMap((path) => {
      const source = readFileSync(join(ROOT, path), 'utf8')
      return [...rewritesIn(source).map((statement) => `${path}: ${statement}`), ...(UPSERT.test(source) ? [`${path}: an upsert`] : [])]
    })
    expect(found.map((line) => line.replace(/^server\/repository\/breakout-snapshots\.ts: /, ''))).toEqual([
      'UPDATE breakout_snapshots SET ${sets} WHERE card_id = @card_id AND brk_computed_at IS NULL',
    ])
    expect(found[0]?.startsWith('server/repository/breakout-snapshots.ts: ')).toBe(true)
    expect(FILL.test(found[0]?.replace('server/repository/breakout-snapshots.ts: ', '') ?? '')).toBe(true)
  })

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
