import type { StatsReport } from '../../../shared/schemas/stats.ts'
import type { Expectancy } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { formatRr } from '../cards/risk/format.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import { isSmallSample, R_SYMBOL, type StatsUnit } from './unit.ts'
import styles from './Stats.module.css'
import blocks from './StatsBlocks.module.css'

/**
 * **An expectancy, never bare** (STATS-1C A1, D-986): its money and R (`MoneyR`, money first — R5), the 95 % interval of
 * the R, its n and how many have an R, «R نامعلوم: n» when some have none, and «نمونه کم است» below the minimum —
 * the figure stays (his Q2). Shared by the tiles and the per-play table.
 */
export function ExpectancyFigure({ figure, currency }: { figure: Expectancy; currency: string }) {
  const words = useWords(STATS_WORDS).expectancy
  const { r_low_hundredths: low, r_high_hundredths: high } = figure
  return (
    <span className={blocks.figures} data-expectancy>
      <MoneyR figure={figure} currency={currency} />
      {low !== null && high !== null && <span className={styles.quiet}>{words.interval(signedR(low), signedR(high))}</span>}
      <span className="tabular">{words.n(figure.n, figure.r_n)}</span>
      {figure.r_unknown_n > 0 && <span data-r-unknown>{words.unknownR(figure.r_unknown_n)}</span>}
      {isSmallSample(figure) && <span className={styles.small} data-small-sample>{words.small}</span>}
    </span>
  )
}

/**
 * **Expectancy, and average win and loss with their ratio** (STATS-1C A1, A2): two tiles, money first in each, every R
 * beside its money; a net of exactly 0 counted apart.
 */
export function ExpectancyTiles({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.expectancy
  const { expectancy, win_loss: winLoss, currency } = report
  const { wins, losses, payoff } = winLoss
  return (
    <section className={styles.block} aria-labelledby="stats-expectancy" data-stats-section="expectancy">
      <h2 id="stats-expectancy" className={styles.heading}>{say.title}</h2>
      <ul className={blocks.tiles}>
        <li className={blocks.tile} data-cell="expectancy">
          <span className={blocks.tileName}>{say.mean}</span>
          {expectancy === null ? <span>{words.none}</span> : <ExpectancyFigure figure={expectancy} currency={currency} />}
        </li>
        <li className={blocks.tile} data-cell="win-loss">
          <span className={blocks.tileName}>{say.winLoss}</span>
          <span>{say.win}: {wins.per_trade === null ? words.equity.noneYet : <MoneyR figure={wins.per_trade} currency={currency} />} <span className="tabular">n {wins.n}</span></span>
          <span>{say.loss}: {losses.per_trade === null ? words.equity.noneYet : <MoneyR figure={losses.per_trade} currency={currency} />} <span className="tabular">n {losses.n}</span></span>
          <span className="tabular">{payoff === null ? say.noRatio : say.ratio(formatRr(payoff.net_hundredths), payoff.r_hundredths === null ? words.noR : formatRr(payoff.r_hundredths))}</span>
          {winLoss.flat_n > 0 && <span className={styles.quiet}>{say.flat(winLoss.flat_n)}</span>}
        </li>
      </ul>
    </section>
  )
}

/** **The charts' unit** (his Q1): the account's money, or R — a cleared chip is money again, never "no unit". */
export function UnitToggle({ unit, onChange, currency }: { unit: StatsUnit; onChange: (unit: StatsUnit) => void; currency: string }) {
  const words = useWords(STATS_WORDS).unit
  return (
    <ChipGroup<StatsUnit>
      name="stats-unit" label={words.label} value={unit} onChange={(next) => { onChange(next ?? 'money') }}
      chips={[{ value: 'money', label: currency }, { value: 'r', label: R_SYMBOL }]}
    />
  )
}
