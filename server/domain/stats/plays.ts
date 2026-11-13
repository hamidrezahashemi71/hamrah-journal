import type { PlayRow } from '../../../shared/schemas/stats-expectancy.ts'
import { shareBp, sumOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'
import { expectancyOf } from './expectancy.ts'

/**
 * **Per play** (STATS-1C A4, D-986). A play is not stored: a #trade reaches one only through its setup (Settings, a
 * version each — `v_trades_enriched.setup` spells it `name vX`, `none` for his «بدون ستاپ», empty when never tagged;
 * D-450: the statistics group by it). One row per value, the two without a play among them — never dropped, so the
 * rows' n add up to the closed trades. Each: n, wins (net > 0) and their share, expectancy with its interval, net. By
 * net, the most first (R5: money orders the lists); ties by the setup's spelling, never-tagged last.
 */
export function playsOf(ordered: readonly ClosedTrade[]): PlayRow[] {
  const groups = new Map<string | null, ClosedTrade[]>()
  for (const trade of ordered) groups.set(trade.setup, [...(groups.get(trade.setup) ?? []), trade])
  const rows = [...groups.entries()].flatMap(([setup, trades]) => {
    const figures = trades.map((trade) => trade.figure)
    const expectancy = expectancyOf(figures)
    const wins = figures.filter((figure) => figure.net_minor > 0).length
    const win_bp = shareBp(wins, figures.length)
    return expectancy === null || win_bp === null ? [] : [{ setup, n: figures.length, wins_n: wins, win_bp, expectancy, total: sumOf(figures) }]
  })
  return rows.sort((a, b) => b.total.net_minor - a.total.net_minor || bySetup(a.setup, b.setup))
}

const bySetup = (a: string | null, b: string | null): number => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)
