import type { ReactNode } from 'react'

import { ltr, ltrPlain, sentence } from '../../../app/locale/isolate.ts'

/**
 * **The day's clock's words** (CLOCK-1, D-1167) — FARSI_COPY_REVIEW §167, APPROVED 2026-12-06 (the plan's §7, rows 1–8). English is
 * the source (O4). Every figure arrives as text and is isolated here (`ltr` on screen, `ltrPlain` in an attribute), so a
 * time, an offset or a day keeps its place in a Farsi line (D-1139). The broker's word is the account's own field, never
 * a word of ours (C14); his zone's word is the local clock's (§87, `LOCAL_CLOCK_WORDS.zone`).
 */
const measured = (day: string): ReactNode => sentence('measured ', ltr(day))

const words = {
  caption: {
    /** Row 1 — the broker's time, its offset measured on today's broker day. */
    broker: (broker: string): string => `${broker} time`,
    /** Row 1b — the offset NOT measured today: the stored offset is never shown as "now" with no sign. */
    stored: (broker: string, day: string): ReactNode => sentence(`${broker} time · `, measured(day)),
    /** Row 2 — his own clock, where no broker clock can be read; `zone` is §87's «Tehran» / «local». */
    local: (zone: string): string => `${zone} time`,
    /** Row 3 — the simulator's played clock (SIM's own bar word, §83). */
    played: 'Simulator time',
  },
  /** Row 1b's mark alone — where a stale offset is said beside the clock's other parts (the converter). */
  measured,
  /** Row 4 — the two faces, named in the press's name. */
  face: { analogue: 'analogue', led: 'LED' },
  /** Row 5 — the clock's accessible name: whose time, the time to the minute, and what a press does (null: no press). */
  name: (caption: string, time: string, face: string | null): string =>
    `${caption} ${ltrPlain(time)}.${face === null ? '' : ` Press for the ${face} face.`}`,
  hint: {
    /** Row 6 — the tooltip's quiet line: the offset and the BROKER day it was measured on (rule 3). */
    measured: (offset: string, day: string): ReactNode => sentence('Broker offset ', ltr(offset), ', measured on broker day ', ltr(day)),
    /** Row 7 — one line for no login, an unmeasured login and a failed read (scope-warden's cut 5). */
    local: 'The broker’s time is not known here — your own clock is shown.',
    /** Row 8 — never a measured day: a played date would break the simulator's veil (D-759). */
    played: 'The simulator’s played moment.',
  },
  /**
   * AMENDMENT A — the converter under the last read (D-1169), rows 9–15. «محلی», «بروکر», «روز بعد» and «روز قبل» are his
   * ruled words (2026-11-30 14:25); the stale mark is `measured` above, the face's own.
   */
  converter: {
    /** Row 9 — the two fields' group, named for a reader. */
    name: 'Local ⇄ broker time',
    /** Row 10 — the field of his own clock. */
    local: 'Local',
    /** Row 11 — the field of the broker's clock. */
    broker: 'Broker',
    /** Row 12 — the converted time falls on the calendar day after the typed one. */
    nextDay: 'next day',
    /** Row 13 — or the day before. */
    previousDay: 'previous day',
    /** Row 14 — the ×'s name: both fields emptied. */
    clear: 'Clear',
    /** Row 15 — no offset known here (the face shows his own clock): nothing is converted, never guessed. */
    unknown: 'The broker’s offset is not known here — nothing is converted.',
  },
}

export default words
