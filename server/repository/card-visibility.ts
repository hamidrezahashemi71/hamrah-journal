/**
 * **Which `cards` rows a query may see** (14e, D-218) — the one place the soft-delete predicate is written.
 *
 * A deleted card keeps its row (migration 0007). So every query against `cards` answers a question it never had to
 * answer before, *does this include what he deleted?*, and the answer is **not** the same everywhere:
 *
 * | query | sees | why |
 * |---|---|---|
 * | a day, a month, the day-tab counts, one card | live | he deleted it; it is not on the page |
 * | the cards the balance is derived from | live | a deleted `#result` still counted is a wrong balance, silently, everywhere |
 * | the open plans — **both** sides of the join | live | a deleted plan is not open; a deleted trade no longer closes its plan |
 * | the day's deleted cards, restoring one | deleted | the way back |
 * | the backup export | all | a backup without them makes a restore destroy what was still recoverable |
 * | the next `sort_index` | all | a restored card must not collide with one written since |
 * | a restore's link check | all | a live trade may point at a plan he deleted — that is the link this keeps |
 * | an account's and the journal's counts | all | deleting the account, or restoring over the journal, destroys them too |
 *
 * `cards-visibility.test.ts` walks the server source for every SQL string that names the table and requires, per
 * mention, one `visible(...)` interpolated into it — or the enclosing declaration on its allow-list with a reason.
 * A rule of "filter everywhere" would break the backup; "filter where it seemed needed" is how the balance breaks.
 */

export type Visibility = 'live' | 'deleted'

/**
 * `deleted_at IS NULL`, or `alias.deleted_at IS NOT NULL` — interpolated straight into the SQL. Only the literals in
 * this function reach the statement; `alias` is always a constant in the calling file, never input.
 *
 * **A #live goes to the bin with its trade, and comes back with it** (LIVE-1, rule 5: deleted "so it can be restored
 * whole"). It is a moment of that trade, so while the trade is in the bin it is on no page, in no count, in nothing a
 * live read sees — and nothing is written to it: the trade's undo or restore is all it takes to bring both back, and
 * the trade's permanent delete takes it by the 0057 CASCADE (`deleted-cards.ts` unlinks its files first). It is not
 * itself in the bin's list: the trade stands for both.
 */
export function visible(state: Visibility, alias?: string): string {
  const of = (column: string): string => (alias === undefined ? column : `${alias}.${column}`)
  if (state === 'deleted') return `${of('deleted_at')} IS NOT NULL`
  // The column is read outside the subquery, so it binds to the caller's own row, aliased or not; the binned ids are one set.
  return `${of('deleted_at')} IS NULL AND (${of('live_of_card_id')} IS NULL OR ${of('live_of_card_id')} NOT IN (SELECT id FROM cards AS live_trade WHERE live_trade.deleted_at IS NOT NULL))`
}
