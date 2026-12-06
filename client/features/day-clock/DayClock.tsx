import { attributeText } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Tooltip } from '../../design/index.ts'
import { LOCAL_CLOCK_WORDS } from '../local-clock/index.ts'
import { AnalogueFace } from './AnalogueFace.tsx'
import { captionOf, hintOf, type DrawnReading } from './captions.ts'
import { DAY_CLOCK_WORDS } from './locale/index.ts'
import { clockText, hhmm } from './reading.ts'
import styles from './DayClock.module.css'

/**
 * **The day's clock, drawn** (CLOCK-1 C3a, D-1168; the plan's §2.2–§2.3) — the face, then two short lines under it: the
 * caption, whose time it is (the broker's, the account's own word — C14 — with «· measured {day}» while the offset is not
 * today's), and the local line, «11:39:37 Tehran», exactly a card's local tooltip (§87) — drawn only while his switch
 * «Show local time» is on (`localLine`), and never when the face itself is his own clock (it would repeat).
 *
 * The face's name is the caption and the time to the minute; the drawing is `aria-hidden`. Not a live region: it never
 * announces. The shared tooltip gives the name's quiet line — the offset and the broker day it was measured on.
 */
export function DayClock({ reading, zone, localLine }: {
  reading: DrawnReading
  /** His clock's word, «Tehran» or «local» (§87). */
  zone: string
  /** His switch, Settings → «Show local time». */
  localLine: 'shown' | 'hidden'
}) {
  const words = useWords(DAY_CLOCK_WORDS)
  const local = useWords(LOCAL_CLOCK_WORDS)
  const caption = captionOf(reading, words, zone)
  const name = words.name(attributeText(caption), hhmm(reading.wall), null)
  const stale = reading.shows === 'broker' ? reading.staleDay : null
  return (
    <div className={styles.clock} data-day-clock={reading.shows} data-clock-stale={stale ?? undefined} data-played={reading.shows === 'played' ? '' : undefined}>
      <Tooltip text={hintOf(reading, words)}>
        <div className={styles.face} role="img" aria-label={name} data-clock-face="analogue" data-clock-time={hhmm(reading.wall)}>
          <AnalogueFace wall={reading.wall} />
        </div>
      </Tooltip>
      <p className={styles.caption} data-clock-caption>{caption}</p>
      {reading.shows !== 'local' && localLine === 'shown' && <p className={styles.local} data-clock-local>{local.tip(clockText(reading.local), zone)}</p>}
    </div>
  )
}
