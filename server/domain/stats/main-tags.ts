import { MAIN_PLAY_NAME } from '../../../shared/schemas/setup.ts'
import type { MainTagRow } from '../../../shared/schemas/stats-expectancy.ts'
import type { ClosedTrade } from './cells.ts'
import { byNet, figuresOf, groupBy } from './plays.ts'

/**
 * **«Main» by his own tags** (HOUG-1 item 8, his ruling of 2026-11-19, D-1027) — of the range's closed trades of the
 * built-in play (`setup_name` `Main` with no version: a setup he named "Main" himself has one, and is never this), one row
 * per tag he put on them, and one for those with none (`tag` null). Each the per-play row's figures — n, wins and their
 * share, the expectancy with its interval, net — so «نمونه کم است» under 20 is the expectancy's own rule. **The rows
 * overlap**: a trade with two tags is in both, so they never add up to «Main»'s n. By net, the most first; ties by the
 * spelling, the untagged last. In close order within each, as every bootstrap reads.
 */
export function mainTagsOf(ordered: readonly ClosedTrade[]): MainTagRow[] {
  const main = ordered.filter((trade) => trade.setup_name === MAIN_PLAY_NAME && trade.setup_version === null)
  const tagged = main.flatMap((trade): { readonly tag: string | null; readonly trade: ClosedTrade }[] =>
    (trade.tags.length === 0 ? [{ tag: null, trade }] : trade.tags.map((tag) => ({ tag, trade }))))
  const byTag = groupBy(tagged, (one) => one.tag)
  const rows = [...byTag].flatMap(([tag, ofTag]) => {
    const figures = figuresOf(ofTag.map((one) => one.trade))
    return figures === null ? [] : [{ tag, ...figures }]
  })
  return rows.sort(byNet((row: MainTagRow) => row.tag))
}
