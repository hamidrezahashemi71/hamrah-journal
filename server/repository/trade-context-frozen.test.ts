import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **A trade's five context answers are written once — held by the source** (SMB7-B, D-935), beside 0060's trigger.
 *
 * Every statement in `server/` that rewrites a `trade_context_answers` row — UPDATE, DELETE, INSERT OR REPLACE, REPLACE
 * INTO, an upsert's DO UPDATE — is refused. There is none to allow: the one writer inserts `ON CONFLICT DO NOTHING`, and
 * the cascades (the card's permanent delete, the account's) take rows by schema, not by statement.
 *
 * Red-proof, against this file alone: an `UPDATE trade_context_answers SET volume = ?` put into the repository — listed.
 */
const TABLE = 'trade_context_answers'
const REWRITE = new RegExp(`\\b(?:UPDATE\\s+(?:OR\\s+\\w+\\s+)?|DELETE\\s+FROM\\s+|INSERT\\s+OR\\s+REPLACE\\s+INTO\\s+|REPLACE\\s+INTO\\s+)${TABLE}\\b[^\`]*`, 'gi')
const UPSERT = new RegExp(`\\bINTO\\s+${TABLE}\\b[^;\`]*?\\bDO\\s+UPDATE\\b`, 'i')

const rewritesIn = (source: string): string[] => [...source.matchAll(REWRITE)].map((match) => match[0].trim())

describe('trade_context_answers is written once', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has no rewrite of a row anywhere in server/', () => {
    const found = sourceFilesUnder('server').filter((path) => !path.includes('.test.')).flatMap((path) => {
      const source = readFileSync(join(ROOT, path), 'utf8')
      return [...rewritesIn(source).map((statement) => `${path}: ${statement}`), ...(UPSERT.test(source) ? [`${path}: an upsert`] : [])]
    })
    expect(found).toEqual([])
  }, 60_000)

  it.each([
    ['UPDATE trade_context_answers SET volume = ?'], ['DELETE FROM trade_context_answers WHERE card_id = ?'],
    ['INSERT OR REPLACE INTO trade_context_answers (card_id) VALUES (?)'], ['REPLACE INTO trade_context_answers (card_id) VALUES (?)'],
  ])('would see %s', (statement) => {
    expect(rewritesIn(`db.prepare(\`${statement}\`)`)).toHaveLength(1)
  })

  it('would see an upsert', () => {
    expect(UPSERT.test('INSERT INTO trade_context_answers (card_id) VALUES (@card_id) ON CONFLICT (card_id) DO UPDATE SET volume = 1')).toBe(true)
  })
})
