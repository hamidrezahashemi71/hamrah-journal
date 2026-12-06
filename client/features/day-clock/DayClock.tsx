import { useState } from 'react'

import { attributeText } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Tooltip } from '../../design/index.ts'
import { LOCAL_CLOCK_WORDS } from '../local-clock/index.ts'
import { AnalogueFace } from './AnalogueFace.tsx'
import { captionOf, hintOf, type DrawnReading } from './captions.ts'
import { otherFace, readClockFace, writeClockFace, type ClockFace } from './faceChoice.ts'
import { LedFace } from './LedFace.tsx'
import { DAY_CLOCK_WORDS } from './locale/index.ts'
import { clockText, hhmm } from './reading.ts'
import styles from './DayClock.module.css'

const local = (): Storage => window.localStorage

/**
 * **The day's clock, drawn** (CLOCK-1 C3a–C3b, D-1168, D-1170; the plan's §2.2–§2.3) — the face, then two short lines under
 * it: the caption, whose time it is (the broker's, the account's own word — C14 — with «· measured {day}» while the offset
 * is not today's), and the local line, «11:39:37 Tehran», exactly a card's local tooltip (§87) — drawn only while his switch
 * «Show local time» is on (`localLine`), and never when the face itself is his own clock (it would repeat).
 *
 * **The face is the press** (his ruling of 2026-11-23 15:40): analogue ⇄ LED, remembered by this browser (`faceChoice`) —
 * the analogue face the emblem and the default. Its name is the caption, the time to the minute and what a press does; the
 * drawing inside is `aria-hidden`. Not a live region: it never announces. The shared tooltip gives the name's quiet line —
 * the offset and the broker day it was measured on.
 */
export function DayClock({ reading, zone, localLine }: {
  reading: DrawnReading
  /** His clock's word, «Tehran» or «local» (§87). */
  zone: string
  /** His switch, Settings → «Show local time». */
  localLine: 'shown' | 'hidden'
}) {
  const words = useWords(DAY_CLOCK_WORDS)
  const localWords = useWords(LOCAL_CLOCK_WORDS)
  const [face, setFace] = useState<ClockFace>(() => readClockFace(local))
  const turn = (): void => {
    const next = otherFace(face)
    setFace(next)
    writeClockFace(local, next)
  }
  const caption = captionOf(reading, words, zone)
  const name = words.name(attributeText(caption), hhmm(reading.wall), words.face[otherFace(face)])
  const stale = reading.shows === 'broker' ? reading.staleDay : null
  return (
    <div className={styles.clock} data-day-clock={reading.shows} data-clock-stale={stale ?? undefined} data-played={reading.shows === 'played' ? '' : undefined}>
      <Tooltip text={hintOf(reading, words)}>
        <button type="button" className={styles.face} aria-label={name} onClick={turn} data-clock-face={face} data-clock-time={hhmm(reading.wall)}>
          {face === 'led' ? <LedFace wall={reading.wall} /> : <AnalogueFace wall={reading.wall} />}
        </button>
      </Tooltip>
      <p className={styles.caption} data-clock-caption>{caption}</p>
      {reading.shows !== 'local' && localLine === 'shown' && <p className={styles.local} data-clock-local>{localWords.tip(clockText(reading.local), zone)}</p>}
    </div>
  )
}
