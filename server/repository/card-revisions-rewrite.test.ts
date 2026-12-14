import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **A row of the history is written by one INSERT, and rewritten by one UPDATE: the join** (0037, D-604; 0092, D-1186). 0092's
 * trigger holds a bulk change's row against an UPDATE — and only that: SQLite fires no trigger for the row a REPLACE takes away,
 * and a DELETE is no UPDATE, so either would lose a batch's row in silence and with it the undo's only record of what the card
 * held. No statement in `server/` is one; this keeps it so (data-integrity-reviewer, M3). The cascades — a card's permanent
 * delete, the account's — take rows by schema, not by statement.
 *
 * Red-proof, against this file alone: a `DELETE FROM card_revisions WHERE id = ?` put into the repository — listed.
 */
const REWRITE = /\b(?:UPDATE\s+(?:OR\s+\w+\s+)?|DELETE\s+FROM\s+|INSERT\s+OR\s+\w+\s+INTO\s+|REPLACE\s+INTO\s+)(?:"?main"?\.)?["[`]?card_revisions\b/gi
const UPSERT = /\bINTO\s+(?:"?main"?\.)?["[]?card_revisions\b[^;`]*?\bON\s+CONFLICT\b/gi
const rewritesIn = (source: string): string[] => [...source.matchAll(REWRITE), ...source.matchAll(UPSERT)].map((match) => match[0].replaceAll(/\s+/g, ' '))

describe('card_revisions — no row is taken away or replaced by a statement', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has one rewrite in server/: the join of a save’s own images', () => {
    const found = sourceFilesUnder('server').filter((path) => !path.includes('.test.')).flatMap((path) => rewritesIn(readFileSync(join(ROOT, path), 'utf8')).map((statement) => `${path}: ${statement}`))
    expect(found).toEqual(['server/repository/card-revisions.ts: UPDATE card_revisions'])
  }, 60_000)

  it.each(['UPDATE OR REPLACE card_revisions SET seq = ?', 'DELETE FROM card_revisions WHERE id = ?', 'DELETE FROM "card_revisions"', 'UPDATE main.card_revisions SET seq = ?', 'INSERT OR REPLACE INTO card_revisions (id) VALUES (?)', 'INSERT OR IGNORE INTO card_revisions (id) VALUES (?)', 'REPLACE INTO card_revisions (id) VALUES (?)', 'INSERT INTO card_revisions (id) VALUES (?) ON CONFLICT DO NOTHING'])('would see %s', (statement) => {
    expect(rewritesIn(`db.prepare(\`${statement}\`)`)).toHaveLength(1)
  })
})
