import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { PlanAdherence } from '../../shared/schemas/trade-review.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'

/**
 * **«طبق پلن؟» answered in the dialog after a result — written into the blank only** (HOUG-1 items 1 + 6, D-1024; the
 * owner's ruling that the dialog's answers are first-answer-stands).
 *
 * The column is the trade's own `plan_adherence` (0023, 0057's `adherence_only_on_a_trade`), the one the trade form
 * edits — so «آمار», the review and the export read it as before, and nothing new is stored. `plan_adherence IS NULL` is
 * in the UPDATE, so an answer he gave — in the form or here — is never replaced, whatever the request asked; the trade
 * form stays the place to change it. One transaction: the write and its revision (`tagPlays`' pattern, D-993), so every
 * change keeps its history row. Not a PATCH of the card, so never a #live (D-911) — the trade is closed when asked.
 *
 * Which kinds, from the registry as `card-play.ts` reads its own: those whose schema names the column — today `#trade`.
 */
const ANSWERS_ADHERENCE = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'plan_adherence')).map((kind) => `'${kind.id}'`).join(', ')

/** `ANSWERED` when a blank was filled; `ALREADY` when every card held an answer, or is not one this writes — nothing written. */
export type AdherenceRecord = 'ANSWERED' | 'ALREADY'

export interface AdherenceInput {
  /**
   * **The trades answered together** (UX-12 item 8, D-1094): every leg of the trades that closed together, or one with
   * «جدا پاسخ می‌دهم». The route has judged the whole list first (`groupRefusal`); here each blank among them is filled.
   */
  readonly cardIds: readonly string[]
  readonly adherence: PlanAdherence
  readonly at: string
  readonly written: WrittenBy
}

/**
 * **One transaction for the whole list** — every blank filled with its revision, or nothing: a throw anywhere (a revision
 * that cannot be written) rolls back every card already written in it. A card that held an answer keeps it (first answer
 * stands, per card) and is not a failure.
 */
export function answerAdherence(db: Db, input: AdherenceInput): AdherenceRecord {
  const write = db.prepare(
    `UPDATE cards SET plan_adherence = @adherence, updated_at = @at
      WHERE id = @id AND plan_adherence IS NULL AND kind IN (${ANSWERS_ADHERENCE}) AND ${visible('live', 'cards')}`,
  )
  return db.transaction((): AdherenceRecord => {
    let answered = 0
    for (const cardId of new Set(input.cardIds)) {
      const before = getCard(db, cardId)
      if (before === null || write.run({ id: cardId, adherence: input.adherence, at: input.at }).changes !== 1) continue
      const after = getCard(db, cardId)
      // Unreachable after a written UPDATE — said, so "every change keeps its history row" holds without a condition.
      if (after === null) throw new Error(`card ${cardId} was written and then could not be read`)
      appendRevision(db, { card: after, written: input.written, at: input.at, before })
      answered += 1
    }
    return answered > 0 ? 'ANSWERED' : 'ALREADY'
  })()
}
