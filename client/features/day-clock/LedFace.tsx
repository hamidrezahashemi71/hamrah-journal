import { hhmm, type Wall } from './reading.ts'
import styles from './DayClock.module.css'

/** The font's «8»s behind the lit digits: every segment, drawn faint — the unlit ones show through (his L3). */
const UNLIT_TIME = '88:88'
const UNLIT_SECONDS = '88'

/**
 * **The LED face** (CLOCK-1 C3b, D-1170; his Q2 = L3, ruled 2026-11-26 11:59) — DSEG7 Classic, a font (keshikan, SIL OFL
 * 1.1: `fonts/DSEG-LICENSE.txt` beside it), fetched only when this face is drawn. HH:MM in `--clock-gold`, the seconds a
 * smaller pair in `--text-secondary` — each over the font's «8»s in `--bg-hover`, the unlit segments: lit and unlit differ
 * by shape and by ink (law 1). Left to right in either language (a clock time, law 5); `aria-hidden` — the press's name says
 * the time. No seconds on a played clock (`wall.s` null), nor, by the stylesheet, under reduced motion.
 */
export function LedFace({ wall }: { wall: Wall }) {
  return (
    <span className={styles.led} dir="ltr" aria-hidden="true">
      <span className={styles.ledTime}>
        <span className={styles.unlit}>{UNLIT_TIME}</span>
        <span className={styles.lit} data-led-time>{hhmm(wall)}</span>
      </span>
      {wall.s !== null && (
        <span className={styles.ledSeconds} data-led-seconds>
          <span className={styles.unlit}>{UNLIT_SECONDS}</span>
          <span className={styles.lit}>{String(wall.s).padStart(2, '0')}</span>
        </span>
      )}
    </span>
  )
}
