import { hhmm, type Reading } from './reading.ts'

/**
 * **His clock ⇄ the broker's, by the day's clock's own offset** (CLOCK-1 AMENDMENT A, D-1169; his ruling of 2026-11-30
 * 14:25) — pure. The shift is read off the very reading the face draws (`readingOf`): the stored offset of this account's
 * own login, or in the simulator the played day's — never a second offset, never one written here (C14). Where the face
 * shows his own clock, or nothing yet, there is no shift: the converter says so and converts nothing — it never guesses.
 */
export type Side = 'local' | 'broker'

/** What he typed, and in which field. */
export interface Typed {
  readonly side: Side
  readonly text: string
}

/** A day either side: the converted time falls on the calendar day after (1) or before (−1) the typed one. */
export type DayStep = -1 | 0 | 1

export interface Converted {
  readonly time: string
  readonly day: DayStep
}

const DAY_MINUTES = 24 * 60
const PERSIAN_ZERO = 0x06f0
const ARABIC_ZERO = 0x0660

/** Digits and one colon, at most five characters; Persian and Arabic-Indic digits read as Latin (numerals stay Latin, UX rule 5). */
export function cleanTyped(text: string): string {
  const latin = Array.from(text, latinDigit).join('')
  const kept = latin.replace(/[^\d:]/g, '')
  const colon = kept.indexOf(':')
  return (colon === -1 ? kept : kept.slice(0, colon + 1) + kept.slice(colon + 1).replace(/:/g, '')).slice(0, 5)
}

/** One character, a Persian or Arabic-Indic digit read as its Latin one by code point (as settleWatch reads them); any other unchanged. */
function latinDigit(char: string): string {
  const code = char.codePointAt(0) ?? 0
  if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) return String(code - PERSIAN_ZERO)
  if (code >= ARABIC_ZERO && code <= ARABIC_ZERO + 9) return String(code - ARABIC_ZERO)
  return char
}

/** `HH:MM`, `H:MM`, `HHMM` or `HMM` → minutes past midnight; anything else — half typed, 24:00, :75 — null. */
export function minutesOf(text: string): number | null {
  const match = /^(\d{1,2}):?(\d{2})$/.exec(text)
  if (match === null) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null
}

/** The broker's clock minus his, in minutes, as the face draws it — null where the face cannot say the broker's time. */
export function shiftOf(reading: Reading, localOffsetMinutes: number): number | null {
  if (reading.shows === 'broker' || reading.shows === 'played') return reading.offsetMinutes - localOffsetMinutes
  return null
}

/** Two clocks a whole day or more apart (+14 h beside −12 h can be): a time would move by more than the one day a mark says. */
const withinADay = (shift: number): boolean => Math.abs(shift) < DAY_MINUTES

/**
 * `minutes` on `from`'s clock, read on the other: its `HH:MM`, and the day it falls on. Null — nothing converted — when the
 * two clocks are a whole day or more apart: «روز بعد» / «روز قبل» could not say where it falls.
 */
export function convert(minutes: number, from: Side, shift: number): Converted | null {
  if (!withinADay(shift)) return null
  const total = minutes + (from === 'local' ? shift : -shift)
  const day: DayStep = total < 0 ? -1 : total >= DAY_MINUTES ? 1 : 0
  const within = total - day * DAY_MINUTES
  return { time: hhmm({ h: Math.floor(within / 60), m: within % 60, s: null }), day }
}

/** The two fields' values, and the day mark beside the converted one. */
export interface ConverterView {
  readonly local: string
  readonly broker: string
  readonly day: { readonly side: Side; readonly step: -1 | 1 } | null
  /** False: no shift is known here, or none a day can hold — the fields say so and convert nothing. */
  readonly known: boolean
}

const other = (side: Side): Side => (side === 'local' ? 'broker' : 'local')

/** What the two fields show: the typed text as typed, the other converted as he types — or empty until it reads as a time. */
export function converterView(typed: Typed | null, shift: number | null): ConverterView {
  const known = shift !== null && withinADay(shift) // the reviewer's NOTE 2: a refused shift is said, never a blank
  if (typed === null) return { local: '', broker: '', day: null, known }
  const minutes = minutesOf(typed.text)
  const converted = shift === null || minutes === null ? null : convert(minutes, typed.side, shift)
  const result = converted?.time ?? ''
  const day = converted === null || converted.day === 0 ? null : { side: other(typed.side), step: converted.day }
  return { local: typed.side === 'local' ? typed.text : result, broker: typed.side === 'broker' ? typed.text : result, day, known }
}

/** The present minute on each clock — the fields' placeholders; null on the broker's side where the face cannot say it. */
export function presentOf(reading: Exclude<Reading, { readonly shows: 'nothing' }>): Readonly<Record<Side, string | null>> {
  if (reading.shows === 'local') return { local: hhmm(reading.wall), broker: null }
  return { local: hhmm(reading.local), broker: hhmm(reading.wall) }
}
