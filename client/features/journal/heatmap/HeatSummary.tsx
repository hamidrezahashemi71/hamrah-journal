import type { ReactNode } from 'react'

import { changeTone, signedPercent } from '../../../../shared/percent.ts'
import { formatScaled } from '../../../../shared/price.ts'
import type { DayHeat } from '../../../../shared/schemas/day-heat.ts'
import { ltr } from '../../../app/locale/isolate.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Money } from '../../../design/index.ts'
import { VEIL } from '../../day-rules/index.ts'
import { shortDayLabel } from '../month.ts'
import { HEATMAP_WORDS } from './locale/index.ts'
import { HEAT_STEPS, type HeatLook } from './look.ts'
import styles from './Heatmap.module.css'

const BP_PER_PERCENT = 100
/** Nothing to say of it: no trade closed, no such day. */
const NONE = '—'

/**
 * **The shown window's own sums** (HEATMAP-1, D-1232): the read's, only written. The eye hides the money — the net — and
 * leaves the counts and the percents. While the read is on its way each figure is «…», in its place.
 */
export function HeatSummary({ heat, money }: { heat: DayHeat | null; money: 'shown' | 'hidden' }) {
  const words = useWords(HEATMAP_WORDS)
  const totals = heat?.totals
  const say = (figure: (known: DayHeat) => ReactNode): ReactNode => (heat === null ? '…' : figure(heat))
  const edge = (of: DayHeat['best']): ReactNode => (of === null ? NONE : <>{ltr(signedPercent(of.pnl_bp))} <span className={styles.quiet}>{ltr(shortDayLabel(of.day))}</span></>)
  return (
    <dl className={styles.summary} data-heat-money={money}>
      <Figure name="trades" label={words.trades}>{say(() => ltr(String(totals?.trades_n)))}</Figure>
      <Figure name="wins" label={words.wins}>{say(() => ltr(String(totals?.wins_n)))}</Figure>
      <Figure name="losses" label={words.losses}>{say(() => ltr(String(totals?.losses_n)))}</Figure>
      <Figure name="win-rate" label={words.winRate}>{say(({ totals: { win_rate } }) => (win_rate.bp === null ? NONE : ltr(`${formatScaled(win_rate.bp, BP_PER_PERCENT)}%`)))}</Figure>
      <Figure name="net" label={words.net}>
        {say(({ totals: { net_minor: net }, currency }) => (
          money === 'hidden' ? VEIL : net === null ? NONE : <Money minor={Math.abs(net)} tone={changeTone(net)} signed={net !== 0} currency={currency} />
        ))}
      </Figure>
      <Figure name="best" label={words.best}>{say((known) => edge(known.best))}</Figure>
      <Figure name="worst" label={words.worst}>{say((known) => edge(known.worst))}</Figure>
    </dl>
  )
}

function Figure({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return <div className={styles.figure} data-heat-figure={name}><dt>{label}</dt><dd className="tabular">{children}</dd></div>
}

/** − and + at the two ends of the ten strengths, so the colours are told apart by a sign too (law 1). Decoration: each cell says its percent. */
export function HeatLegend() {
  const swatch = (look: HeatLook): ReactNode => <span key={look} className={styles.swatch} data-look={look} />
  return (
    <div className={styles.legend} aria-hidden="true" data-heat-legend>
      <span>−</span>
      {[...HEAT_STEPS].reverse().map((step) => swatch(`loss-${step}`))}
      {HEAT_STEPS.map((step) => swatch(`profit-${step}`))}
      <span>+</span>
    </div>
  )
}
