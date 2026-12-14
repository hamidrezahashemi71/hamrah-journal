import { getCardKind } from '../../shared/card-kinds/index.ts'
import { drawnLinkRefusal, planLinkRefusal, settlesLinkRefusal } from '../../shared/card-kinds/link.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { invalidationOffSide } from '../../shared/schemas/plan-cancel.ts'
import { answersOutsideSetup, NO_SUCH_CHECKLIST_ITEM } from '../../shared/schemas/trade-review.ts'
import type { LinkTargets } from './cards.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { getCardInAnyState } from './deleted-cards.ts'
import { hasAiSource } from './ai-sources.ts'
import { WriteRefused } from './refusals.ts'
import { checklistItemIds } from './setups.ts'

/**
 * **The rules a card write must pass that a CHECK constraint cannot express**, and the types that carry
 * their refusals up to the HTTP boundary.
 *
 * Lifted out of `cards.ts` on day 18, when the ticket rule took that file past its ratchet ceiling — and
 * a file-length ratchet is never paid for by deleting the reasoning around the code (owner's ruling). The
 * seam is real rather than convenient: everything here answers *may this row exist?* by looking at
 * **other rows**, which is exactly what a `CHECK` cannot do and why these live in the repository rather
 * than in the schema.
 */

/** A link a card may not have — to the wrong kind, to another account, or to nothing (D-091). */
export class CardLinkRefused extends WriteRefused {
  override name = 'CardLinkRefused'
}

/**
 * **One MetaTrader object is already on a live card of this kind** (day 18, D-235).
 *
 * The *guarantee* is `idx_cards_ticket`, the partial unique index migration 0008 added. This type exists
 * so the refusal reaches him as a sentence naming the ticket and the kind, rather than as
 * `UNIQUE constraint failed: cards.account_id, cards.kind, cards.mt5_ticket` —
 * `PHASE2_MT5_FILL_SPEC.md` §7 asks for exactly that.
 */
export class CardTicketTaken extends WriteRefused {
  override name = 'CardTicketTaken'
}

/**
 * The live card of `kind` in `accountId` already holding `ticket`, or null.
 *
 * **Live only**, because that is what the index keys on: a deleted card's ticket is free (D-229), and a
 * refusal pointing at a card he cannot see is worse than no refusal at all.
 */
export function cardHoldingTicket(db: Db, accountId: string, kind: string, ticket: string): Card | null {
  const row: unknown = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards
        WHERE account_id = ? AND kind = ? AND mt5_ticket = ? AND ${visible('live')}`,
    )
    .get(accountId, kind, ticket)
  return row === undefined ? null : cardOfRow(row)
}

/**
 * **The double fill, refused in words before the index refuses it in SQL** (D-235).
 *
 * Pressing the fill twice on one order would otherwise write two `#plan` cards about one position, and
 * nothing in the app would ever say so. The index is what makes that impossible; this is what makes the
 * refusal readable. Both exist on purpose — `migrate-ticket.integration.test.ts` proves the index still
 * refuses it with this check absent, because a rule that lives only in a function is a property of
 * whoever calls it (D-087), and `restoreNewestBackup` calls `createCard` directly.
 *
 * Uniqueness is per **(account, kind, ticket)**: a `#plan` and the `#trade` recorded from it may both
 * hold one `POSITION:` ticket, because three kinds about one position are three records of one thing,
 * not three counts of it.
 */
export function assertTicketFree(db: Db, row: Card): void {
  if (row.mt5_ticket === null) return

  /**
   * **A row that is already deleted is not in the index, so it is not this rule's business** — and
   * getting that wrong is how a check like this breaks a restore.
   *
   * A backup holds every card, deleted ones included (`listAllCards`), and `restoreStoredBackup`
   * re-inserts them all through `createCard` in one transaction. A legal journal — a plan he deleted,
   * and a second plan filled from the same order afterwards (D-229 permits exactly this) — arrives here
   * as two inserts carrying one ticket. Without this line the deleted one is refused, the transaction
   * rolls back, and **the backup cannot restore itself**, which is the worst failure a backup has
   * (D-074). Found by writing the restore case; it was not caught by anything else.
   *
   * The rule is simply that this check must permit exactly what the index permits, and the index is
   * `WHERE mt5_ticket IS NOT NULL AND deleted_at IS NULL`.
   */
  if (row.deleted_at !== null) return

  const held = cardHoldingTicket(db, row.account_id, row.kind, row.mt5_ticket)
  if (held === null || held.id === row.id) return

  throw new CardTicketTaken(
    `${row.mt5_ticket} is already on a ${getCardKind(row.kind).hashtag} in this account`,
  )
}

/**
 * **D-091, enforced where every write passes** — the route, a restore, and whatever calls this next.
 *
 * A CHECK cannot look at the row a foreign key points to, so the kind and the account of the linked
 * card are checked here, against the rule in `shared/card-kinds/link.ts`. In the repository rather
 * than the route for D-087's reason: a guarantee that lives in the caller is a property of who calls,
 * and `restoreNewestBackup` calls `createCard` directly.
 *
 * Only on create. Both links are write-once — `from_plan_card_id` and `settles_card_id` are outside the
 * UPDATE's SET clause — so there is no second path to check.
 */
export function assertLinkAllowed(db: Db, row: Card, links: LinkTargets): void {
  const find = links === 'live' ? getCard : getCardInAnyState
  // Both link columns, each by its own rule: a trade's plan (D-091) and, since 0014, a result's trade.
  const refusal =
    (row.from_plan_card_id === null ? null : planLinkRefusal(row, find(db, row.from_plan_card_id))) ??
    (row.settles_card_id === null ? null : settlesLinkRefusal(row, find(db, row.settles_card_id)))
  if (refusal !== null) throw new CardLinkRefused(refusal)
}

/**
 * **The third link, a plan's analysis, by the same rule** (0030, PLAN-1; `drawnLinkRefusal`). Apart from the two above
 * because it is the one link a patch may move: `updateCard` asks when it changes, and only then — so an edit of a plan
 * whose analysis he has since deleted is not refused for a link it did not touch.
 */
export function assertDrawnAllowed(db: Db, row: Card, links: LinkTargets): void {
  if (row.analysis_card_id === null) return
  const find = links === 'live' ? getCard : getCardInAnyState
  const refusal = drawnLinkRefusal(row, find(db, row.analysis_card_id))
  if (refusal !== null) throw new CardLinkRefused(refusal)
}

/** A card he may not edit: its kind is written by a sync only (23B-4), or made by the journal from his edit (LIVE-1). */
export class CardNotEditable extends WriteRefused {
  override name = 'CardNotEditable'
}

/** What he may change on a card only a sync writes: his own words. Its images are a table of their own, never a patch. */
const SYNC_ONLY_EDITABLE: readonly string[] = ['body']

/**
 * **A card of a kind only a sync writes keeps the broker's facts** — its amount, ticket, broker stamp and time — and
 * takes his text like any card (owner's rulings: 23B-4 locked it whole; 23B-5 "he adds only text and images, on every
 * kind", D-360). A patch that would CHANGE any column but `body` is refused by name; one that repeats a stored value
 * changes nothing and passes, so a form that sends its time back unchanged is not refused for it. `amount_minor` is not
 * in the update input's omit list, so this is its guard. Passed the card `updateCard` read, and handed it back.
 *
 * A #live (`entry: 'automatic'`, LIVE-1) is held the same way: it is the moment the journal filed — its time, its trade —
 * and his to write on, not to re-date.
 */
export function refuseSyncOnlyEdit(card: Card | null, patch: Readonly<Record<string, unknown>>): Card | null {
  const entry = card === null ? 'form' : getCardKind(card.kind).entry
  if (card === null || entry === 'form') return card
  const stored: Readonly<Record<string, unknown>> = card
  const changed = Object.keys(patch).filter((column) => !SYNC_ONLY_EDITABLE.includes(column) && patch[column] !== stored[column])
  if (changed.length > 0) {
    const keeper = entry === 'sync-only' ? 'what MetaTrader wrote' : 'the moment the journal filed'
    throw new CardNotEditable(`a ${getCardKind(card.kind).hashtag} card keeps ${keeper} — only its text is edited, not ${changed.join(', ')}`)
  }
  return card
}

/** Who saw the stop being set, as the refusal names it. */
const STOP_SOURCE_WORDS: Readonly<Record<NonNullable<Card['stop_source']>, string>> = {
  ORDER: 'the opening order',
  RECORDER: 'the recorder',
  TERMINAL_LOG: "this terminal's log",
}

/**
 * **A stop MetaTrader saw being set is not edited** (day 23C-2, D-375; the stop's domain refusal — `scope-warden` cut its
 * lock in the form). Risk and R:R are computed from `stop_price_scaled`, and `stop_source` says who saw it set: a patch
 * that moved the stop would leave the source vouching for a value it never saw. A patch that repeats the stored stop
 * passes, which is what the edit form sends; a stop he typed (`stop_source` null) stays his to edit.
 */
export function refuseRecordedStopEdit(card: Card | null, patch: Readonly<Record<string, unknown>>): Card | null {
  if (card === null || card.stop_source === null || !('stop_price_scaled' in patch)) return card
  if (patch.stop_price_scaled === card.stop_price_scaled) return card
  throw new CardNotEditable(`this stop was recorded from ${STOP_SOURCE_WORDS[card.stop_source]} when it was set — risk is computed from it, so it is not edited`)
}

/** A card naming a setup or an AI source the Settings lists do not hold, or answering an item its setup does not have. */
export class CardSettingRefused extends WriteRefused {
  override name = 'CardSettingRefused'
}

/**
 * **A card's setup and its AI source are rows of the two Settings lists, and its checklist answers are its setup's**
 * (0029, SET-1). The first two are the table's foreign keys; they are said here first so the refusal is a sentence and
 * not `FOREIGN KEY constraint failed`. The third was `CardSchema`'s until the setups became rows — a row schema may
 * not read a table — and is the repository's now, for D-087's reason: a guarantee that lives in the caller is a
 * property of who calls, and a restore calls `createCard` directly.
 *
 * On create and on every update: all three are his to change. A retired setup or a hidden source is still a row, and a
 * card may go on naming it — retiring is about the pickers, not about what was true of a trade.
 */
/**
 * **What a create checks before its INSERT**, gathered in one place (`createCard`): the links and the drawn link, against
 * live cards or — on a restore — any; the ticket; the Settings names. And **a risk typed afterwards is never written with
 * a new card** (PLAYS-1C, 0071, D-1002): it is his press on «تکمیل داده‌ها» alone (`card-risk-typed.ts`), on a trade
 * that exists and closed — so a create carrying one is refused, whoever calls, but a restore, which writes the file's rows
 * as they were recorded (data-integrity-reviewer, PLAYS-1C pass 1: a future "duplicate a trade" would otherwise copy it).
 */
export function assertCreateAllowed(db: Db, row: Card, links: LinkTargets): void {
  assertLinkAllowed(db, row, links)
  assertDrawnAllowed(db, row, links)
  assertTicketFree(db, row)
  assertSettingsKnown(db, row)
  if (links !== 'live') return
  if (row.risk_typed_minor !== null || row.risk_typed_at !== null) throw new TypedRiskOnCreate('a risk typed afterwards is written by its own press on «تکمیل داده‌ها», never with a new card')
  if (row.day_tack !== null) throw new TackOnCreate('a card is tacked by its own press, never made tacked') // it would pass the renumbering by (D-1117)
  if (row.moved_to_at !== null) throw new PlaceOnCreate('a card is born at its own time — it is moved by its own press, never made moved') // a copy of a moved card would carry its place (D-1179)
  // A new plan's invalidation on the winning side of its entry (PLAN-CANCEL-1A) — a write's rule, never a restore's (`card-build.ts`).
  if (invalidationOffSide(row) !== null) throw new CardNotEditable(row.direction === 'LONG' ? "a LONG's invalidation is at or below its entry — move it in «لغو ساختاری», or clear it" : "a SHORT's invalidation is at or above its entry — move it in «لغو ساختاری», or clear it")
}

/** A create that carries a risk typed afterwards (`assertCreateAllowed`) — a 400 in words. */
export class TypedRiskOnCreate extends WriteRefused {
  override name = 'TypedRiskOnCreate'
}

/** A create that carries a moved card's place in the day's list (`assertCreateAllowed`, FEED-MOVE-1) — a 400 in words; only a restore's row may. */
export class PlaceOnCreate extends WriteRefused {
  override name = 'PlaceOnCreate'
}

/** A create that carries a place at the day's top (`assertCreateAllowed`, DAY-PIN-1) — a 400 in words; only a restore's row may. */
export class TackOnCreate extends WriteRefused {
  override name = 'TackOnCreate'
}

export function assertSettingsKnown(db: Db, row: Card): void {
  if (row.setup_id !== null) {
    const items = checklistItemIds(db, row.setup_id)
    if (items === null) throw new CardSettingRefused('this card names a setup that is not in the Settings list')
    if (answersOutsideSetup(row.checklist_answers, items).length > 0) throw new CardSettingRefused(NO_SUCH_CHECKLIST_ITEM)
  }
  if (row.author_source_id !== null && !hasAiSource(db, row.author_source_id)) {
    throw new CardSettingRefused('this card names an AI source that is not in the Settings list')
  }
}
