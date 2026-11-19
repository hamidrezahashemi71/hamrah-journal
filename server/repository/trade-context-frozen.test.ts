import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **His answers written once are written once — held by the source**, beside each table's trigger: a trade's five
 * context answers (0060, SMB7-B, D-935) and what brought him in (0076, HOUG-1, D-1024).
 *
 * Every statement in `server/` that rewrites a row of either table — UPDATE, DELETE, INSERT OR REPLACE, REPLACE INTO, an
 * upsert's DO UPDATE — is refused. There is none to allow: each one writer inserts `ON CONFLICT DO NOTHING`, and the
 * cascades (the card's permanent delete, the account's) take rows by schema, not by statement.
 *
 * Red-proof, against this file alone: an `UPDATE trade_context_answers SET volume = ?` put into the repository — listed;
 * an `UPDATE entry_triggers SET entry_trigger = ?` likewise.
 */
const TABLES = ['trade_context_answers', 'entry_triggers'] as const

const rewriteOf = (table: string): RegExp =>
  new RegExp(`\\b(?:UPDATE\\s+(?:OR\\s+\\w+\\s+)?|DELETE\\s+FROM\\s+|INSERT\\s+OR\\s+REPLACE\\s+INTO\\s+|REPLACE\\s+INTO\\s+)${table}\\b[^\`]*`, 'gi')
const upsertOf = (table: string): RegExp => new RegExp(`\\bINTO\\s+${table}\\b[^;\`]*?\\bDO\\s+UPDATE\\b`, 'i')

const rewritesIn = (source: string, table: string): string[] => [...source.matchAll(rewriteOf(table))].map((match) => match[0].trim())

describe.each(TABLES)('%s is written once', (table) => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has no rewrite of a row anywhere in server/', () => {
    const found = sourceFilesUnder('server').filter((path) => !path.includes('.test.')).flatMap((path) => {
      const source = readFileSync(join(ROOT, path), 'utf8')
      return [...rewritesIn(source, table).map((statement) => `${path}: ${statement}`), ...(upsertOf(table).test(source) ? [`${path}: an upsert`] : [])]
    })
    expect(found).toEqual([])
  }, 60_000)

  it.each([
    [`UPDATE ${table} SET volume = ?`], [`DELETE FROM ${table} WHERE card_id = ?`],
    [`INSERT OR REPLACE INTO ${table} (card_id) VALUES (?)`], [`REPLACE INTO ${table} (card_id) VALUES (?)`],
  ])('would see %s', (statement) => {
    expect(rewritesIn(`db.prepare(\`${statement}\`)`, table)).toHaveLength(1)
  })

  it('would see an upsert', () => {
    expect(upsertOf(table).test(`INSERT INTO ${table} (card_id) VALUES (@card_id) ON CONFLICT (card_id) DO UPDATE SET volume = 1`)).toBe(true)
  })
})
