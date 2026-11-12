import { answerSymbolOf } from '../../shared/analysis-symbol.ts'
import { CARD_KIND_LIST, CARD_KINDS, CardKindIdSchema } from '../../shared/card-kinds/index.ts'
import { assignRefs } from '../../shared/card-ref/ref.ts'
import type { Db } from './connection.ts'

/**
 * **The TypeScript a migration file needs after its SQL, inside the same transaction** — keyed by the file, run by
 * `migrate()` before the foreign-key check, so the step and its SQL commit or unwind together. One so far.
 *
 * Only what SQL cannot say goes here: 0054's backfill must read Claude's answers with the one parser the journal has
 * (`planOfferOf`), and SQLite has no such function; 0067's writes base 32, which SQLite cannot either.
 */
export const POST_STEPS: Readonly<Record<string, (db: Db) => void>> = {
  '0054_brk1.sql': fillAnalysisSymbolsFromAnswers,
  '0067_note1b.sql': fillCardRefs,
}

/**
 * **0067's backfill** (NOTE-1B, D-975): every card — deleted ones too, so one restored from the bin keeps its id — gets
 * its reference id in the one order `assignRefs` gives them, earliest written first; a backup written before 0067 is
 * given the same ids on restore by the same function. Not an edit of his: no revision, no `updated_at`. Refuses to
 * finish — the whole migration with it — if any card is left without one.
 */
function fillCardRefs(db: Db): void {
  const rows = db.prepare('SELECT id, kind, created_at FROM cards WHERE ref IS NULL').all() as { id: string; kind: string; created_at: string }[]
  const taken = new Set((db.prepare('SELECT ref FROM cards WHERE ref IS NOT NULL').all() as { ref: string }[]).map((row) => row.ref))
  const candidates = rows.map((row) => ({ id: row.id, created_at: row.created_at, letter: CARD_KINDS[CardKindIdSchema.parse(row.kind)].refLetter }))
  const write = db.prepare('UPDATE cards SET ref = ? WHERE id = ? AND ref IS NULL')
  for (const [id, ref] of assignRefs(candidates, taken)) write.run(ref, id)
  const left = (db.prepare('SELECT COUNT(*) AS n FROM cards WHERE ref IS NULL').get() as { n: number }).n
  if (left !== 0) throw new Error(`0067: ${String(left)} card(s) left without a reference id`)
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
