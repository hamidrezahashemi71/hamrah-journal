import { handsOf, type Wall } from './reading.ts'
import styles from './DayClock.module.css'

/** The twelve batons, every 30°; the four at 12, 3, 6 and 9 the gold ones. */
const BATONS = Array.from({ length: 12 }, (_, index) => index * 30)

const turned = (angle: number): string => `rotate(${String(angle)} 80 80)`

/**
 * **The analogue face — the emblem and the default** (CLOCK-1 C3a, D-1168; his Q1 = A1, ruled 2026-11-26 11:59: "the
 * reference" — `specs\clock\candidates\analogue.html`'s first row, drawn to its numbers at 160 px). The mark's two bars are
 * its hands: the HOLLOW hour hand (`--mark-stroke`, its outline 1.5 px — a whole device pixel at 100–200 % scaling, its
 * opening open) and the SOLID gold minute hand (`--clock-gold`); a hairline second hand (`--text-faint`); a hub. Only the 12
 * batons — gold at 12 / 3 / 6 / 9, the text's ink elsewhere — and never the 60 minute ticks: at the clock's one size they
 * are noise. No numerals. Every colour a class of `DayClock.module.css`, never a presentation attribute (a `fill` cannot
 * hold a token — `Mark.module.css`'s note).
 *
 * Never mirrored: clockwise is not a direction of text (law 5). `aria-hidden`: the clock's name says the time. The minute
 * hand steps once a minute and the hour hand moves with it; only the second hand moves each second — and none is drawn on a
 * played clock (`wall.s` null), nor, by the stylesheet, under reduced motion.
 */
export function AnalogueFace({ wall }: { wall: Wall }) {
  const hands = handsOf(wall)
  return (
    <svg className={styles.analogue} viewBox="0 0 160 160" width="160" height="160" aria-hidden="true" focusable="false">
      <circle cx="80" cy="80" r="79.5" className={styles.dial} />
      {BATONS.map((angle) => (angle % 90 === 0
        ? <rect key={angle} x="78.5" y="7" width="3" height="13" className={styles.major} transform={turned(angle)} data-baton="major" />
        : <rect key={angle} x="79" y="8" width="2" height="9" className={styles.minor} transform={turned(angle)} data-baton="minor" />))}
      <rect x="76.5" y="38" width="7" height="47" rx="0.75" className={styles.hourHand} transform={turned(hands.hour)} data-hand="hour" />
      <rect x="78" y="16" width="4" height="72" rx="0.5" className={styles.minuteHand} transform={turned(hands.minute)} data-hand="minute" />
      {hands.second !== null && <line x1="80" y1="94" x2="80" y2="12" className={styles.secondHand} transform={turned(hands.second)} data-hand="second" />}
      <circle cx="80" cy="80" r="3" className={styles.hub} />
    </svg>
  )
}
