import type { ReactNode } from 'react'

import type { Words } from '../../app/locale/words.ts'
import { formatOffset } from '../clock-notice/index.ts'
import type en from './locale/en.ts'
import type { Reading } from './reading.ts'

/**
 * **What the clock says under it and in its tooltip** (CLOCK-1 C3a, D-1168; the plan's §2.5 table) — pure, the words
 * handed in, so the static-markup tests read the very sentence the page draws. The caption says whose time it is; the
 * tooltip's quiet line says how it is known.
 */
export type DrawnReading = Exclude<Reading, { readonly shows: 'nothing' }>

type ClockWords = Words<typeof en>

/** Whose time the face shows: the broker's (its stored day said when it is not today's), his own, or the simulator's. */
export function captionOf(reading: DrawnReading, words: ClockWords, zone: string): ReactNode {
  if (reading.shows === 'broker') return reading.staleDay === null ? words.caption.broker(reading.broker) : words.caption.stored(reading.broker, reading.staleDay)
  if (reading.shows === 'played') return words.caption.played
  return words.caption.local(zone)
}

/** The tooltip's line: the offset and the broker day it was measured on; that his own clock is shown; the played moment. */
export function hintOf(reading: DrawnReading, words: ClockWords): ReactNode {
  if (reading.shows === 'broker') return words.hint.measured(formatOffset(reading.offsetMinutes), reading.measuredDay)
  if (reading.shows === 'played') return words.hint.played
  return words.hint.local
}
