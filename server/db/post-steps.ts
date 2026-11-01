import { answerSymbolOf } from '../../shared/analysis-symbol.ts'
import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { Db } from './connection.ts'

/**
 * **The TypeScript a migration file needs after its SQL, inside the same transaction** — keyed by the file, run by
 * `migrate()` before the foreign-key check, so the step and its SQL commit or unwind together. One so far.
 *
 * Only what SQL cannot say goes here: 0054's backfill must read Claude's answers with the one parser the journal has
 * (`planOfferOf`), and SQLite has no such function.
 */
export const POST_STEPS: Readonly<Record<string, (db: Db) => void>> = {
  '0054_brk1.sql': fillAnalysisSymbolsFromAnswers,
}

/** The kinds that hold `analysis_symbol` — read off the registry, never named. */
const HOLDERS = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'analysis_symbol')).map((kind) => kind.id)

/**
 * **0054's backfill** (the owner's ruling, D-871): every #analysis saved straight from one of Claude's answers gets the
 * symbol that answer names — deleted ones too, so a restore from the bin has it. Nothing else: an analysis he typed
 * stays NULL, and so does one whose answer names no symbol the journal would write. Not an edit of his — no revision,
 * no `updated_at` — a column the migration adds, filled with what the journal already held.
 */
function fillAnalysisSymbolsFromAnswers(db: Db): void {
  const rows = db.prepare(
    `SELECT c.id AS card_id, m.body AS answer, q.body AS question
       FROM ai_messages m JOIN cards c ON c.id = m.saved_card_id
       LEFT JOIN ai_messages q ON q.thread_id = m.thread_id AND q.seq = m.seq - 1 AND q.role = 'USER'
      WHERE m.role = 'AI' AND c.analysis_symbol IS NULL AND c.kind IN (${HOLDERS.map(() => '?').join(', ')})
      ORDER BY c.id, m.seq`,
  ).all(...HOLDERS) as { card_id: string; answer: string; question: string | null }[]
  const fill = db.prepare('UPDATE cards SET analysis_symbol = ? WHERE id = ? AND analysis_symbol IS NULL')
  for (const row of rows) {
    const symbol = answerSymbolOf(row.answer, row.question)
    if (symbol !== null) fill.run(symbol, row.card_id)
  }
}
