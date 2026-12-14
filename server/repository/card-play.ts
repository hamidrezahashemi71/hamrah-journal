import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Measurement } from '../../shared/clock-history.ts'
import type { UntaggedTrade } from '../../shared/schemas/play-tag.ts'
import { brokerWall } from '../../shared/trade-stamps/broker-wall.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **A card's play, after the fact — read and written** (PLAY-1A item 1.3, D-993; PLAYS-1B item 1, D-996 … D-998). A play
 * is a setup's name (his Q2), so the column is the card's own `setup_id`; nothing new is stored.
 *
 * - **Today's untagged trades** (`untaggedTradesOf`): the trades «پایان روز» lists once he ends the day, one press each —
 *   live trades of the account on the header's day (the broker's, placed as every stamp is: `brokerWall`; with no broker
 *   clock, the journal day), naming no setup, and leg 1 or no leg: a later leg follows leg 1 (`effectiveSetup`, D-540),
 *   so it is settled by leg 1's press and never listed on its own.
 * - **Every card of a range with no play** (`untaggedOf`, «تکمیل داده‌ها»): trades and plans — `ownPress`, the one
 *   predicate the list and the write share (live, beside it), so what is listed is exactly what a press can write.
 * - **The press** (`tagPlays`): **empty → value, once** — the pattern of `inheritPlanSetup` (D-536) and the blank fills
 *   (D-497). `setup_id IS NULL` is in the UPDATE, so a play he set — «بدون پلی» included, a decision and not a blank — is
 *   never replaced, whatever the request asked; one transaction for the list, each write with its revision; the answer
 *   says which were tagged and which skipped. With `withPlan` (the bulk screen's press only — his Q1 of PLAYS-1B), a
 *   trade written takes its plan along: the plan it was recorded from, filled in the same transaction if blank, with a
 *   revision of its own.
 *
 * Which kinds, from the registry as `card-order-type.ts` reads its own — never a kind named here: `CARRIES_A_PLAY` names a
 * setup (`setup_id` in the kind's schema: today `#trade` and `#plan`); `TAKES_A_PLAY`, today's strip, those of them that
 * are positions — a pyramid's legs (`leg_index` too: today `#trade`).
 */
const kindsWith = (...columns: readonly string[]): string =>
  CARD_KIND_LIST.filter((kind) => columns.every((column) => Object.hasOwn(kind.schema.shape, column))).map((kind) => `'${kind.id}'`).join(', ')
export const CARRIES_A_PLAY = kindsWith('setup_id')
export const TAKES_A_PLAY = kindsWith('setup_id', 'leg_index')

/**
 * **A card his own press settles** — naming no setup, and leg 1, no leg, or a later leg whose leg 1 no live card holds
 * (in the bin, or never recorded: PLAY-1A's data-integrity review, note 9). Leg 1 is the live card whose ticket is the
 * pyramid's id — `effectiveSetup`'s lookup, as `tradeFacts` and `trade-reasons.ts` make it — so a later leg with a live
 * leg 1 follows it and is settled by leg 1's press, never its own. The card's own visibility is said at each query, beside
 * this (`cards-visibility.test.ts` counts it there). `alias` is a constant of this file, never input.
 */
function ownPress(alias: string): string {
  const first = `${alias}_first`
  return `${alias}.setup_id IS NULL AND (${alias}.leg_index IS NULL OR ${alias}.leg_index = 1 OR NOT EXISTS (
      SELECT 1 FROM cards AS ${first}
       WHERE ${first}.account_id = ${alias}.account_id AND ${first}.mt5_ticket = ${alias}.pyramid_id AND ${first}.id <> ${alias}.id
         AND ${visible('live', first)}))`
}

/** A day before and a day after the header's day: the broker's day and the journal's differ by hours, never by more. */
function around(day: string): readonly [string, string] {
  const shift = (days: number): string => brokerDayOfUnix(brokerMidnight(day) + days * DAY_SECONDS) // calendar arithmetic, no clock read
  return [shift(-1), shift(1)]
}

export function untaggedTradesOf(db: Db, accountId: string, day: string, offsets: readonly Measurement[]): UntaggedTrade[] {
  const [from, to] = around(day)
  const rows = db.prepare(
    `SELECT id FROM cards
      WHERE account_id = @accountId AND kind IN (${TAKES_A_PLAY}) AND day BETWEEN @from AND @to
        AND setup_id IS NULL AND (leg_index IS NULL OR leg_index = 1) AND ${visible('live')}
      ORDER BY occurred_at, id`,
  ).all({ accountId, from, to }) as { id: string }[]
  return rows.flatMap(({ id }) => {
    const card = getCard(db, id)
    if (card === null) return []
    const onDay = (brokerWall(card, offsets).brokerDay ?? card.day) === day
    return onDay ? [{ card_id: card.id, day: card.day, occurred_at: card.occurred_at, symbol: card.symbol, direction: card.direction }] : []
  })
}

/** One card a press settles: its day, and its plan's id when it was recorded from one. */
export interface UntaggedCard {
  readonly card_id: string
  readonly kind: CardKindId
  readonly day: string
  readonly plan_card_id: string | null
}

/**
 * **Every card of the range with no play, oldest first** (PLAYS-1B item 1): `ownPress` cards of the account filed on a
 * journal day from `from` to `to` — by day, then instant, then id. **A plan a listed trade was recorded from is not a row
 * of its own** (his Q1): it rides that trade's press (`withPlan`). One whose trades are tagged, or filed outside the
 * range, is listed on its own.
 *
 * **A leg 1 filed before `from`** is listed too when a later leg of it, in the range, names no play
 * (data-integrity-reviewer, PLAYS-1B finding 2): that leg follows its leg 1 and is never its own row, so without it the
 * range would show nothing left while «آمار» still counts the leg never tagged. Its row comes first, dated as it is.
 */
export function untaggedOf(db: Db, accountId: string, from: string, to: string): UntaggedCard[] {
  return db.prepare(
    `SELECT card.id AS card_id, card.kind AS kind, card.day AS day, card.from_plan_card_id AS plan_card_id FROM cards AS card
      WHERE card.account_id = @accountId AND card.kind IN (${CARRIES_A_PLAY}) AND card.day <= @to
        AND ${visible('live', 'card')} AND ${ownPress('card')}
        AND (card.day >= @from OR EXISTS (
          SELECT 1 FROM cards AS leg
           WHERE leg.account_id = card.account_id AND leg.pyramid_id = card.mt5_ticket AND leg.id <> card.id
             AND leg.day BETWEEN @from AND @to AND leg.setup_id IS NULL AND ${visible('live', 'leg')}))
        AND NOT EXISTS (
          SELECT 1 FROM cards AS rider
           WHERE rider.from_plan_card_id = card.id AND rider.account_id = card.account_id AND rider.kind IN (${CARRIES_A_PLAY})
             AND rider.day BETWEEN @from AND @to AND ${visible('live', 'rider')} AND ${ownPress('rider')})
      ORDER BY card.day, card.occurred_at, card.id`,
  ).all({ accountId, from, to }) as UntaggedCard[]
}

/** **The texts of these cards**, live ones only, by id — a listed row's plan text (a plan in the bin says nothing). */
export function textsOf(db: Db, ids: readonly string[]): ReadonlyMap<string, string> {
  const wanted = [...new Set(ids)]
  if (wanted.length === 0) return new Map()
  const rows = db.prepare(`SELECT id, body FROM cards WHERE id IN (${wanted.map(() => '?').join(', ')}) AND ${visible('live')}`).all(...wanted) as { id: string; body: string }[]
  return new Map(rows.map((row) => [row.id, row.body]))
}

/** A play the list does not hold: refused in words before anything is written (the table's foreign key is the backstop). */
export class PlayRefused extends WriteRefused {
  override name = 'PlayRefused'
}

export interface Tagged {
  readonly tagged: readonly string[]
  readonly skipped: readonly string[]
}

export interface TagInput {
  readonly accountId: string
  readonly cardIds: readonly string[]
  readonly setupId: string
  readonly at: string
  readonly written: WrittenBy
  /** The bulk screen's press: a trade written takes its blank plan along (his Q1). Today's strip never asks for it. */
  readonly withPlan?: boolean
}

export function tagPlays(db: Db, input: TagInput): Tagged {
  const write = db.prepare(
    `UPDATE cards SET setup_id = @setupId, updated_at = @at
      WHERE id = @id AND account_id = @accountId AND kind IN (${CARRIES_A_PLAY}) AND ${visible('live', 'cards')} AND ${ownPress('cards')}`,
  )
  /** Blank → his play, with its revision; false when the card is not one a press settles (the UPDATE matched nothing). */
  const settle = (id: string): boolean => {
    const before = getCard(db, id)
    if (before === null || write.run({ id, setupId: input.setupId, at: input.at, accountId: input.accountId }).changes !== 1) return false
    const after = getCard(db, id)
    // Unreachable after a written UPDATE — said, so "every change keeps its history row" holds without a condition (reviewer's note).
    if (after === null) throw new Error(`card ${id} was written and then could not be read`)
    appendRevision(db, { card: after, written: input.written, at: input.at, before })
    return true
  }
  return db.transaction((): Tagged => {
    if (db.prepare('SELECT 1 FROM setups WHERE id = ?').get(input.setupId) === undefined) throw new PlayRefused(`there is no setup ${input.setupId}`)
    const tagged: string[] = []
    const skipped: string[] = []
    for (const id of new Set(input.cardIds)) {
      if (tagged.includes(id)) continue // a plan that already rode its trade's press, asked for again in the same list
      if (!settle(id)) {
        skipped.push(id)
        continue
      }
      tagged.push(id)
      const plan = input.withPlan === true ? (getCard(db, id)?.from_plan_card_id ?? null) : null
      if (plan !== null && !tagged.includes(plan) && settle(plan)) tagged.push(plan)
    }
    return { tagged, skipped }
  })()
}
