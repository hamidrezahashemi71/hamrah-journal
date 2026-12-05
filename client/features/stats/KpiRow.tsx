import { formatMinor } from '../../../shared/money.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import type { CapUse } from '../../../shared/schemas/stats-layout.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { VEIL } from '../day-rules/index.ts'
import { CapMeter } from './charts/CapMeter.tsx'
import { ExpectancyTile, WinLossTile } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { useStatsMoney } from './statsMoney.tsx'
import styles from './Stats.module.css'
import blocks from './StatsBlocks.module.css'

/**
 * A drawdown tile: the worst measured day's use of the cap in money and %, its day, the bar, and the days not measured —
 * or, for R31 trailing, why it is not measured here (data-integrity-reviewer S1; the live strip shows the trail). Behind
 * the balance's veil the two sums are «••••» and the % stays (STATS-HIDE-1, D-1150).
 */
function CapTile({ name, use, currency, cell }: { name: string; use: CapUse; currency: string; cell: string }) {
  const words = useWords(STATS_WORDS).kpi
  const money = useStatsMoney()
  const sum = (minor: number): string => (money === 'veiled' ? VEIL : `${formatMinor(minor)} ${currency}`)
  return (
    <li className={blocks.tile} data-cell={cell} data-cap-state={use.state}>
      <span className={blocks.tileName}>{name}</span>
      {use.state === 'off' ? <span>{words.off}</span>
        : use.state === 'trailing' ? <span className={styles.quiet}>{words.trailing}</span>
        : use.state === 'unmeasured' ? <span>{words.noneMeasured(use.unmeasured_n)}</span>
        : (
          <>
            <span className="tabular">{words.used(use.bound, sum(use.used_minor), sum(use.cap_minor), formatPct(use.used_bp))}</span>
            <CapMeter use={use} />
            <span>{words.worstDay(use.day)}</span>
            {use.unmeasured_n > 0 && <span className={styles.quiet}>{words.unmeasured(use.unmeasured_n)}</span>}
          </>
        )}
    </li>
  )
}

/**
 * **The KPI row — the page's top** (STATS-1C B1, D-987; his B1 "a top KPI row", above «اجرای پلن» by his approval):
 * win rate, trades, expectancy with its interval, average win and loss with their ratio, and the daily and total
 * drawdown against the account's own caps — the range's worst measured day, never today's. Balance, the largest fall and
 * the losing streak stay with the curve (scope-warden: no figure twice).
 */
export function KpiRow({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).kpi
  const { win_rate: rate, caps, currency } = report
  return (
    <section className={styles.block} aria-labelledby="stats-kpi" data-stats-section="kpi">
      <h2 id="stats-kpi" className={styles.heading}>{words.title}</h2>
      <ul className={blocks.tiles}>
        <li className={blocks.tile} data-cell="win-rate">
          <span className={blocks.tileName}>{words.winRate}</span>
          <span className={`${blocks.score} tabular`}>{rate.bp === null ? '—' : formatPct(rate.bp)}</span>
          <span className="tabular">{words.winRateValue(rate.bp === null ? '—' : formatPct(rate.bp), rate.wins_n, rate.n)}</span>
        </li>
        <li className={blocks.tile} data-cell="trades">
          <span className={blocks.tileName}>{words.trades}</span>
          <span className="tabular">{words.tradesValue(report.closed_n, report.open_n)}</span>
        </li>
        <ExpectancyTile report={report} />
        <WinLossTile report={report} />
        <CapTile name={words.daily} use={caps.daily} currency={currency} cell="cap-daily" />
        <CapTile name={words.total} use={caps.total} currency={currency} cell="cap-total" />
      </ul>
    </section>
  )
}
