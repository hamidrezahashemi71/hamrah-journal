import type { ReactNode } from 'react'

import type { OutcomePart, Outcomes } from '../../../../shared/schemas/stats-layout.ts'
import { attributeText } from '../../../app/locale/isolate.ts'
import styles from './Segment.module.css'

/** A block this narrow prints no count on itself — its n is in the legend beside it (dataviz: no label that will not fit). */
const LABEL_MIN_BP = 800

/**
 * **The outcome split as one segmented bar** (STATS-1C B3, his Q3: a bar, not a donut — UI_DESIGN_SYSTEM §6, no pies;
 * D-987). Five parts in the bar's fixed order, each block as wide as its share (a part with none draws nothing), 2-px
 * gaps between them, left to right in both languages. **Told apart by lightness, not by hue**: the design system's quiet
 * tones sit at one lightness and fail a categorical check (worst adjacent ΔE 4.1, D-987), so the blocks alternate the
 * two strongest chart neutrals — every neighbour ΔE ≥ 23 — and each part is named, in order, in the legend in words
 * with its n and share, its count printed on its block where it fits (law 1). No profit or loss tint (D-900).
 */
export function SegmentBar({ outcomes, names, label, countOf }: {
  outcomes: Outcomes
  names: Readonly<Record<OutcomePart, string>>
  label: string
  countOf: (n: number, shareBp: number | null) => ReactNode
}) {
  const shown = outcomes.parts.filter((part) => part.n > 0)
  const toneOf = (part: OutcomePart): string | null => {
    const at = shown.findIndex((one) => one.part === part)
    return at < 0 ? null : ((at % 2 === 0 ? styles.light : styles.mid) ?? null)
  }
  // Its share isolated as in the legend: an attribute takes no element, so as two marks (BIDI-1, D-1157; `attributeText`).
  const spoken = outcomes.parts.map((part) => `${names[part.part]} ${attributeText(countOf(part.n, part.share_bp))}`).join(' · ')
  return (
    <figure className={styles.figure} data-outcome-bar>
      <figcaption className={styles.question}>{label}</figcaption>
      <div className={styles.bar} dir="ltr" data-chart-ltr role="img" aria-label={spoken}>
        {shown.map((part) => (
          <span key={part.part} className={`${styles.block} ${toneOf(part.part) ?? ''}`} style={{ flexGrow: part.n }} data-part={part.part}>
            {part.share_bp !== null && part.share_bp >= LABEL_MIN_BP ? part.n : null}
          </span>
        ))}
      </div>
      <ol className={styles.legend}>
        {outcomes.parts.map((part) => (
          <li key={part.part} data-part={part.part}>
            <span className={`${styles.swatch} ${toneOf(part.part) ?? styles.none}`} aria-hidden="true" />
            {names[part.part]} <span className="tabular">{countOf(part.n, part.share_bp)}</span>
          </li>
        ))}
      </ol>
    </figure>
  )
}
