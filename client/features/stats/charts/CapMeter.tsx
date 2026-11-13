import type { CapUse } from '../../../../shared/schemas/stats-layout.ts'
import styles from './Cap.module.css'

/** How much of the track a use fills, in whole percent — the cap is the track's end; a breach fills it and no more. */
export const meterPercent = (usedBp: number): number => Math.min(100, Math.round(usedBp / 100))

/**
 * **A drawdown against its cap, as a bar** (STATS-1C B1, D-987): the track is the cap, its end in the limits' rust
 * (`--chart-limit`, never the loss red); the fill is what the range's worst measured day used, in a chart neutral. Left
 * to right in both languages, like every chart; the words beside it carry the figure (law 1), so the bar is decoration
 * for the eye only (`aria-hidden`).
 */
export function CapMeter({ use }: { use: Extract<CapUse, { state: 'measured' }> }) {
  return (
    <span className={styles.track} dir="ltr" aria-hidden="true" data-cap-meter={use.used_bp}>
      <span className={styles.fill} style={{ inlineSize: `${String(meterPercent(use.used_bp))}%` }} />
    </span>
  )
}
