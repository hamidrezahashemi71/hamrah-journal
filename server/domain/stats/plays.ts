import type { PlayAfterCloseRow, PlayRow, PlayVersionRow } from '../../../shared/schemas/stats-expectancy.ts'
import { MAIN_PLAY_NAME } from '../../../shared/schemas/setup.ts'
import { foldName } from '../../../shared/setups/day-play.ts'
import { shareBp, sumOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'
import { expectancyOf } from './expectancy.ts'

/**
 * **Per play — by NAME, the versions under it** (STATS-1C A4, D-986; PLAY-1A, D-991). A play is a setup's name, stable
 * across its versions (his ruling Q2: a setup carries the play, no new entity): `v_trades_enriched.setup_name` — its own
 * setup's, else its pyramid's leg 1's — `Main` with no version for the built-in play (HOUG-1, D-1026), null when never
 * tagged. One row per name, the two
 * without a play among them — never dropped, so these rows' n and `playsAfterCloseOf`'s add up to the closed trades — and under each named play one
 * row per `setup_version`, adding up to it. Each: n, wins (net > 0) and their share, expectancy with its interval, net. By
 * net, the most first (R5: money orders the lists); ties by the spelling, never-tagged last.
 */
export function playsOf(ordered: readonly ClosedTrade[]): PlayRow[] {
  const rows = [...groupBy(atTradeTime(ordered), (trade) => playKey(trade.setup_name, trade.setup_version))].flatMap(([, trades]) => {
    const play = trades[0]?.setup_name ?? null
    const figures = figuresOf(trades)
    if (figures === null) return []
    // A version is a named play's only: «بدون ستاپ» and a card naming none have none.
    const versions = [...groupBy(trades.filter((trade) => trade.setup_version !== null), (trade) => trade.setup_version ?? '')].flatMap(([version, ofVersion]) => {
      const own = figuresOf(ofVersion)
      return own === null ? [] : [{ version, ...own }]
    })
    return [{ play, ...figures, versions: versions.sort(byNet((row: PlayVersionRow) => row.version)) }]
  })
  return rows.sort(byNet((row: PlayRow) => row.play))
}

/**
 * **The trades a play may be judged by** (SETUP-BULK-1, D-1188; his ruling of 2026-12-02 11:16): all but those whose play was
 * put on them after they had closed — a play chosen with the result in sight is no evidence for it (RESEARCH_RULES R1–R2).
 * A trade that names no play stays: nothing was named late.
 */
export const atTradeTime = (trades: readonly ClosedTrade[]): ClosedTrade[] => trades.filter((trade) => trade.setup_named_after_close !== true)

/**
 * **The rest, by play name only** (D-1188) — «پلی پس از بستن», the table under the per-play one. Never summed with it, and a
 * trade is in exactly one of the two: their n add up to the closed trades. The same figures, the same order.
 */
export function playsAfterCloseOf(ordered: readonly ClosedTrade[]): PlayAfterCloseRow[] {
  const late = ordered.filter((trade) => trade.setup_named_after_close === true)
  const rows = [...groupBy(late, (trade) => playKey(trade.setup_name, trade.setup_version))].flatMap(([, trades]) => {
    const play = trades[0]?.setup_name ?? null
    const figures = figuresOf(trades)
    return play === null || figures === null ? [] : [{ play, ...figures }]
  })
  return rows.sort(byNet((row: PlayAfterCloseRow) => row.play))
}

/**
 * **A play's key: its name as the table compares names** (`foldName`, NOCASE) — `PLAY-1` and `Play-1` are one play, drawn
 * under the spelling met first (data-integrity-reviewer m1); null, never tagged, its own. **The built-in play its own
 * too** (HOUG-1, data-integrity-reviewer's M1 of D-1026): `Main` with no version — every named setup has one — keyed so no
 * folded name can meet it, so a setup he named "Main" before HOUG-1 is never summed with it.
 */
const BUILT_IN_KEY = '\u0000built-in'
export const playKey = (name: string | null, version: string | null): string | null =>
  name === null ? null : name === MAIN_PLAY_NAME && version === null ? BUILT_IN_KEY : foldName(name)

/** Groups in the order given — close order, so each group's bootstrap reads its trades in one order. */
export function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item])
  return groups
}

export function figuresOf(trades: readonly ClosedTrade[]): Omit<PlayVersionRow, 'version'> | null {
  const figures = trades.map((trade) => trade.figure)
  const expectancy = expectancyOf(figures)
  const wins = figures.filter((figure) => figure.net_minor > 0).length
  const win_bp = shareBp(wins, figures.length)
  return expectancy === null || win_bp === null ? null : { n: figures.length, wins_n: wins, win_bp, expectancy, total: sumOf(figures) }
}

/** Net, the most first; ties by the spelling, null (never tagged) last. */
export const byNet = <R extends { readonly total: { readonly net_minor: number } }>(spelling: (row: R) => string | null) =>
  (a: R, b: R): number => b.total.net_minor - a.total.net_minor || bySpelling(spelling(a), spelling(b))

export const bySpelling = (a: string | null, b: string | null): number => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)
