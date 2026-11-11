import { PREP_DAY_FA } from '../../../shared/prep/card-words.ts'
import type { CrossCheck } from '../../../shared/prep/rules.ts'
import { ROUTINE_DAY_FA } from '../../../shared/routine/day-words.ts'
import type { DayRoutineRow } from '../../../shared/schemas/day-routine.ts'
import type { DayWatchView } from '../../../shared/watch/view.ts'
import { watchSection } from './watch-text.ts'

/**
 * **day.md's morning — the day's routine row, then the prep's cross-check** (SMB7-C, S2, S8; PREP-1, D-942). Pure.
 *
 * `## Routine` is the day's one routine fact (0062): his «تأیید پرپ» and whether «آیین پیش‌بازار» finished, with his
 * strength read and what he passed by. It is written on a day that has a routine row or a prep card — a day the
 * indicator prepared is one the routine could run on, so it says «نه» plainly; a day before either is not a day he
 * skipped it, and has no section. Recorded, never a gate (SMB7): STATS will set the done days beside the others.
 *
 *   ## Routine (آیین پیش‌بازار)
 *
 *   تأیید پرپ: 10:02                       — or: تأیید پرپ: نه
 *   آیین پیش‌بازار: انجام شد 10:14          — or: آیین پیش‌بازار: نه
 *   قدرت روز: قوی                          — only when he gave it
 *   رد شده: کارت صبح، پنج دقیقه سکوت        — only when the finish passed something by
 *
 * `## Watch` follows them (WATCH-1, D-955): whether the journal was watching this day — `watch-text.ts`.
 *
 * `## Prep` says only the cross-check now, and only when SIG-A's row and the indicator's differ; one prep per symbol, so
 * a day with two names each line's symbol and neither speaks for the other.
 */
export interface PrepExport {
  readonly symbol: string
  readonly cross: CrossCheck
}

type LocalTime = (at: string) => string

const clock = (localTime: LocalTime, at: string): string => localTime(at).slice(-5)

export function routineSection(routine: DayRoutineRow | null, prepDay: boolean, localTime: LocalTime): string[] {
  if (routine === null && !prepDay) return []
  const confirmed = routine?.prep_confirmed_at ?? null
  const finished = routine?.finished_at ?? null
  const skipped = routine?.skipped_steps ?? []
  return [
    ROUTINE_DAY_FA.heading,
    '',
    confirmed === null ? ROUTINE_DAY_FA.notConfirmed : ROUTINE_DAY_FA.confirmed(clock(localTime, confirmed)),
    finished === null ? ROUTINE_DAY_FA.notFinished : ROUTINE_DAY_FA.finished(clock(localTime, finished)),
    ...(routine?.strength == null ? [] : [ROUTINE_DAY_FA.strength[routine.strength]]),
    ...(skipped.length === 0 ? [] : [ROUTINE_DAY_FA.skipped(skipped.map((step) => ROUTINE_DAY_FA.step[step]).join('، '))]),
    '',
  ]
}

export function prepSection(preps: readonly PrepExport[] | undefined): string[] {
  const differing = (preps ?? []).filter((prep) => prep.cross.state === 'differ')
  if (differing.length === 0) return []
  const named = (symbol: string): string => ((preps ?? []).length > 1 ? `${symbol}: ` : '')
  return [PREP_DAY_FA.heading, '', ...differing.map((prep) => `${named(prep.symbol)}${PREP_DAY_FA.differ}`), '']
}

/** What day.md's morning is written from — `DayExport`'s own fields, read by `readDayExport`. */
export interface MorningExport {
  /** The day's prep cards' cross-checks (PREP-1) and its routine row (SMB7-C, 0062) — none on a day with neither. */
  readonly prep?: readonly PrepExport[]
  readonly routine?: DayRoutineRow | null
  /** Was the journal watching this day (WATCH-1, 0064) — null for an account SIG-A's pass never watched. */
  readonly watch?: DayWatchView | null
}

/** All three, in the day's order — the routine row, the prep's warning under it, then the day's watch. */
export function morningSections(input: MorningExport, localTime: LocalTime): string[] {
  return [...routineSection(input.routine ?? null, (input.prep ?? []).length > 0, localTime), ...prepSection(input.prep), ...watchSection(input.watch)]
}
