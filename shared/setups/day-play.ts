import type { PrepPlay } from '../prep/rules.ts'
import type { DayContextMark, Setup } from '../schemas/setup.ts'

/**
 * **A play is a setup's name; the day decides which** (PLAY-1A; the owner's plan-mode rulings of 2026-11-13, Q2; D-991).
 * Pure reads over the Settings page's list.
 *
 * - **Which setup a prep-born `#plan` opens with** (`playSetupOf`): the prep already works out PLAY_1 on a trend day and
 *   PLAY_2 on a range day (`prepPlayOf`); his mark «روز روند / روز رنج» (`setups.day_context`, 0070) says which of his
 *   setups that is. Among the versions he still trades, the one marked for that day — the newest, when two versions of
 *   the play are both marked. None marked: none, and the form asks him (his Q4: a plan saves only with a play pressed).
 * - **One name per mark** (`dayContextHolder`): two different plays both marked for trend days would leave the pre-fill
 *   a guess, so the one writer refuses the second, and the Settings form says so before he saves — this function, both
 *   sides. Two versions of ONE name may both carry it: they are the same play.
 */

const CONTEXT_OF: Readonly<Record<PrepPlay, DayContextMark>> = { PLAY_1: 'TREND', PLAY_2: 'RANGE' }

/** The day mark a prep play is played on — PLAY_1 a trend day, PLAY_2 a range day (MARKET_PREP step 1). */
export const contextOfPlay = (play: PrepPlay): DayContextMark => CONTEXT_OF[play]

type Marked = Pick<Setup, 'id' | 'name' | 'day_context' | 'retired_at' | 'created_at'>

/**
 * **A play's name as the table compares it** — SQLite's `NOCASE`, exactly: the 26 ASCII letters folded, nothing else
 * (0029). `PLAY-1` and `Play-1` are one play everywhere: here, and in the statistics' grouping (data-integrity-reviewer m1).
 */
export const foldName = (text: string): string => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
const nocase = foldName
const sameName = (one: string | null, other: string | null): boolean => one !== null && other !== null && nocase(one) === nocase(other)

/**
 * The setup a prep-born plan of this play opens with, or null when no version he still trades carries its mark — **or
 * when two different names do** (only a restore can bring that: the writer refuses it), so the form asks him rather than
 * the journal guessing between two plays (data-integrity-reviewer m3).
 */
export function playSetupOf<S extends Marked>(play: PrepPlay, setups: readonly S[]): S | null {
  const context = contextOfPlay(play)
  const marked = setups.filter((setup) => setup.retired_at === null && setup.name !== null && setup.day_context === context)
  if (new Set(marked.map((setup) => foldName(setup.name ?? ''))).size > 1) return null
  // The newest version first, by the instant (a stamp's offset may differ); the id breaks a tie, so one list, one answer.
  const sorted = [...marked].sort((one, other) => Date.parse(other.created_at) - Date.parse(one.created_at) || (one.id < other.id ? 1 : -1))
  return sorted[0] ?? null
}

/**
 * **Another play already holding this mark** — the name of a version he still trades, of a different name (its case
 * ignored, as the table compares names), marked for the same day. Null when the mark is free, or no mark is asked for.
 * `except` is the version being saved, so its own mark never counts against it.
 */
export function dayContextHolder(setups: readonly Marked[], wanted: { readonly name: string; readonly day_context: DayContextMark | null }, except: string | null): string | null {
  if (wanted.day_context === null) return null
  const holder = setups.find((setup) =>
    setup.id !== except && setup.retired_at === null && setup.day_context === wanted.day_context && setup.name !== null && !sameName(setup.name, wanted.name))
  return holder?.name ?? null
}
