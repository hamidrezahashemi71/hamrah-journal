import { useWords } from '../../app/locale/useWords.ts'
import styles from '../settings/Settings.module.css'
import { LOCAL_CLOCK_WORDS } from './locale/index.ts'
import { useLocalClock } from './localClock.ts'

/** **Settings → «نمایش ساعت محلی»** (WRAP-3-LIVE item 2, D-763): one tick, this browser's (`localClock.ts`). */
export function LocalClockSection() {
  const words = useWords(LOCAL_CLOCK_WORDS)
  const [choice, choose] = useLocalClock()

  return (
    <section className={styles.section} aria-label={words.label} data-local-clock-settings>
      <label className={styles.tick}>
        <input type="checkbox" checked={choice === 'shown'} data-local-clock onChange={(event) => { choose(event.target.checked ? 'shown' : 'hidden') }} />
        <span>{words.label}</span>
      </label>
    </section>
  )
}
