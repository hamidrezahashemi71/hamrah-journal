import { STATS_MIN_N, type Amount, type MoneyR as MoneyRFigure } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Money } from '../../design/index.ts'
import { Veiled } from '../day-rules/Veiled.tsx'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { STATS_WORDS } from './locale/index.ts'
import { useStatsMoney } from './statsMoney.tsx'
import styles from './Stats.module.css'

/**
 * **The page's only way to show an R: after its money** (RESEARCH_RULES R5, the brief's amendment E; D-896). It takes
 * the pair, never a bare R, so a cell cannot show one without the other — `stats-render.test.ts` reads every `data-cell`
 * of a rendered page for it. Money leads in its profit or loss tone with its sign; R follows, plain; an R that cannot
 * be measured (no stop) says so instead of a 0. The money behind the balance's veil, the R staying as on the card (D-667):
 * by the page's one answer (`useStatsMoney`, STATS-HIDE-1, D-1150) — or, given, `veiled`: a row's own (the trade table,
 * UX-10B, D-1018).
 */
export function MoneyR({ figure, currency, veiled }: { figure: MoneyRFigure; currency: string; veiled?: boolean }) {
  const words = useWords(STATS_WORDS)
  const page = useStatsMoney()
  const net = figure.net_minor
  return (
    <span className={styles.moneyR} data-money-r>
      <Veiled veiled={veiled ?? page === 'veiled'}><Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : net < 0 ? 'loss' : 'plain'} signed={net !== 0} currency={currency} /></Veiled>
      <span aria-hidden="true">·</span>
      <bdi className="tabular" dir="ltr">{figure.r_hundredths === null ? words.noR : signedR(figure.r_hundredths)}</bdi>
    </span>
  )
}

/**
 * **A cell's n and its two figures — or, under five trades, its n and «نمونه کم» and no figure** (the owner's ruling R2;
 * UI_DESIGN_SYSTEM §6). Three table cells, each marked `data-cell`.
 */
export function AmountCells({ amount, currency }: { amount: Amount; currency: string }) {
  const words = useWords(STATS_WORDS)
  const mean = amount.n >= STATS_MIN_N ? amount.per_trade : null
  return (
    <>
      <td className="tabular" data-cell="n">{amount.n}</td>
      {mean === null ? (
        <td className={styles.small} colSpan={2} data-cell="small">{words.small}</td>
      ) : (
        <>
          <td data-cell="sum"><MoneyR figure={amount.sum} currency={currency} /></td>
          <td data-cell="per-trade"><MoneyR figure={mean} currency={currency} /></td>
        </>
      )}
    </>
  )
}
