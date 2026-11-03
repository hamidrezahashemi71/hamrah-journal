/**
 * **Whether a position is still open, by what the journal holds** (LIVE-1) — the question a #live is born on: his edit
 * of a #trade is filed as a moment of it only while it is open (owner's rulings of 2026-11-02 14:35).
 *
 * **A position MetaTrader holds** — "#live belongs to what actually happens in MT5 (a real open position)", the owner's
 * words: a trade with no MetaTrader ticket behind it is a record he typed, and a #result he typed never links to it
 * (only the sync links one, D-334), so nothing could ever say it closed — it is unknown, and an unknown is never read as
 * open (`data-integrity-reviewer`'s M1 on LIVE-1: every back-filled trade would have filed a #live on its next edit).
 *
 * Of those: open when nothing has settled it (`tradeOutcome`'s own first rule), and still open after a partial close —
 * every close says how much it closed and together they are less than was opened (the owner's ruling of 2026-10-18 that
 * `mayGoLive` reads). A close that does not say its volume closes it as far as this knows.
 *
 * Written for the new code alone (`scope-warden`'s cut): `mayGoLive` adds the same ticket to the same arithmetic and
 * `partlyOpen` sums a pyramid's legs, and neither is moved onto this.
 */
export function isOpenTrade(
  trade: { readonly volume_lots_hundredths: number | null; readonly mt5_ticket: string | null; readonly mt5_position_ticket: string | null },
  settling: readonly { readonly closed_volume_lots_hundredths: number | null }[],
): boolean {
  if (trade.mt5_ticket === null && trade.mt5_position_ticket === null) return false
  if (settling.length === 0) return true
  if (trade.volume_lots_hundredths === null) return false
  let closed = 0
  for (const close of settling) {
    if (close.closed_volume_lots_hundredths === null) return false
    closed += close.closed_volume_lots_hundredths
  }
  return closed < trade.volume_lots_hundredths
}
