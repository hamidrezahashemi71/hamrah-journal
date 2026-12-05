import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { ROLLING_WINDOWS } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { RollingChart } from './charts/RollingChart.tsx'
import { UnitToggle } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { useStatsMoney } from './statsMoney.tsx'
import { drawnUnit, type StatsUnit } from './unit.ts'
import styles from './Stats.module.css'

/**
 * **«امید ریاضی در طول زمان»** (STATS-1C A3, D-986): the unit chips (dollars first, his Q1) and the two rolling lines —
 * or, before the shorter window is full, how many closed trades it is drawn from and how many there are. Behind the
 * balance's veil, in R (`drawnUnit`, STATS-HIDE-1).
 */
export function RollingBlock({ report, unit, onUnit }: { report: StatsReport; unit: StatsUnit; onUnit: (unit: StatsUnit) => void }) {
  const words = useWords(STATS_WORDS).rolling
  const { w20, w50 } = report.rolling
  const money = useStatsMoney()
  const drawn = drawnUnit(unit, money)
  return (
    <section className={styles.block} aria-labelledby="stats-rolling" data-stats-section="rolling">
      <h2 id="stats-rolling" className={styles.heading}>{words.title}</h2>
      {w20.length === 0 ? <p className={styles.quiet}>{words.notYet(report.closed_n, ROLLING_WINDOWS.w20)}</p> : (
        <>
          <UnitToggle name="stats-unit-rolling" unit={drawn} money={money} onChange={onUnit} currency={report.currency} />
          <RollingChart w20={w20} w50={w50} unit={drawn} money={money} currency={report.currency} />
        </>
      )}
    </section>
  )
}
