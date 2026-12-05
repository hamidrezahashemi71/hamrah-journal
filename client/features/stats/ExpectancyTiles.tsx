import type { StatsReport } from '../../../shared/schemas/stats.ts'
import type { Expectancy } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { formatRr } from '../cards/risk/format.ts'
import { CompleteLink } from '../completion/CompleteLink.tsx'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import type { StatsMoney } from './statsMoney.tsx'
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
 * **The expectancy tile** (STATS-1C A1): the figure never bare, in the KPI row. With «R نامعلوم», the way to «تکمیل
 * داده‌ها», where each such trade says why and takes a risk typed afterwards (PLAYS-1C). **That risk's own line** under
 * a hairline (his PLAYS-1B Q2): the tile's own figure over those trades alone — never added to the one above (D-1003).
 */
export function ExpectancyTile({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const { expectancy, typed_later: typedLater } = report
  return (
    <li className={blocks.tile} data-cell="expectancy">
      <span className={blocks.tileName}>{words.expectancy.mean}</span>
      {expectancy === null ? <span>{words.none}</span> : <ExpectancyFigure figure={expectancy} currency={report.currency} />}
      {expectancy !== null && expectancy.r_unknown_n > 0 && <CompleteLink accountId={report.account_id} from={report.from} to={report.to} />}
      {typedLater !== null && (
        <span className={blocks.typedLater} data-typed-later>
          <span className={blocks.typedLaterName}>{words.expectancy.typedLater}</span>
          <ExpectancyFigure figure={typedLater} currency={report.currency} />
        </span>
      )}
    </li>
  )
}

/**
 * **Average win and loss with their ratio** (STATS-1C A2): money first on each side, every R beside its money; a net of
 * exactly 0 counted apart.
 */
export function WinLossTile({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.expectancy
  const { win_loss: winLoss, currency } = report
  const { wins, losses, payoff } = winLoss
  return (
    <li className={blocks.tile} data-cell="win-loss">
      <span className={blocks.tileName}>{say.winLoss}</span>
      <span>{say.win}: {wins.per_trade === null ? words.equity.noneYet : <MoneyR figure={wins.per_trade} currency={currency} />} <span className="tabular">n {wins.n}</span></span>
      <span>{say.loss}: {losses.per_trade === null ? words.equity.noneYet : <MoneyR figure={losses.per_trade} currency={currency} />} <span className="tabular">n {losses.n}</span></span>
      <span className="tabular">{payoff === null ? say.noRatio : say.ratio(formatRr(payoff.net_hundredths), payoff.r_hundredths === null ? words.noR : formatRr(payoff.r_hundredths))}</span>
      {winLoss.flat_n > 0 && <span className={styles.quiet}>{say.flat(winLoss.flat_n)}</span>}
    </li>
  )
}

/**
 * **The charts' unit** (his Q1): the account's money, or R — a cleared chip is money again, never "no unit". Each chart
 * carries its own chips over one choice (`useStatsUnit` in the page), so pressing either moves both. `unit` is the one
 * drawn (`drawnUnit`): while the page's money is veiled it is R and both chips are held, disabled — no word added
 * (STATS-HIDE-1, D-1150).
 */
export function UnitToggle({ name, unit, money, onChange, currency }: { name: string; unit: StatsUnit; money: StatsMoney; onChange: (unit: StatsUnit) => void; currency: string }) {
  const words = useWords(STATS_WORDS).unit
  return (
    <ChipGroup<StatsUnit>
      name={name} label={words.label} value={unit} disabled={money === 'veiled'} onChange={(next) => { onChange(next ?? 'money') }}
      chips={[{ value: 'money', label: currency }, { value: 'r', label: R_SYMBOL }]}
    />
  )
}
