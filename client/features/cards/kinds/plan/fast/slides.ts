import { stopIsOnLosingSide } from '../../../../../../shared/schemas/card-rules.ts'

/**
 * **The fast plan's decisions, pure** (FAST-PLAN-1, D-1213) — «پلن سریع» draws what these say, as the context questions draw
 * `trade-context/flow.ts`'s. A slide asks one thing; its answer is judged by the plan form's own check (`refused`), never here.
 *
 * - **One forward step**: the next icon, Enter and a pasted price are the same step. A slide whose answer is refused — or not
 *   given — stays and says why; nothing is skipped in silence.
 * - **The last step saves**: from the target the plan is saved as the main form's «افزودن» saves it.
 */
export const ASKED = ['symbol', 'side', 'entry', 'stop', 'target'] as const
export type AskedSlide = (typeof ASKED)[number]
export type SlideId = AskedSlide

/** Why each slide cannot be left yet — the form's own words — or null once its answer is taken. */
export type Refused = Readonly<Record<SlideId, string | null>>

/** What he has answered so far, as the form's draft holds it — with the side only once he pressed one. */
export interface Answers {
  readonly symbol: string | null
  readonly sidePicked: boolean
  readonly direction: 'LONG' | 'SHORT'
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
}

/**
 * **Why each slide cannot be left** — the form's own refusals first (`found`, by column), then what is missing. The stop's side is the
 * row's own rule, asked here (`stopIsOnLosingSide`): the form leaves it to the server, whose refusal would come after the last
 * press, from a slide he has already left.
 */
export function refusedOf(answers: Answers, found: Readonly<Record<string, string>>, words: { readonly noSymbol: string; readonly noSide: string; readonly enterPrice: string; readonly stopSide: string }): Refused {
  const { direction, entryScaled, stopScaled, targetScaled } = answers
  const price = (column: string, scaled: number | null): string | null => found[column] ?? (scaled === null ? words.enterPrice : null)
  const wrongSide = entryScaled !== null && stopScaled !== null && !stopIsOnLosingSide(direction, entryScaled, stopScaled)
  return {
    symbol: answers.symbol === null ? words.noSymbol : null,
    side: answers.sidePicked ? (found.setup_id ?? null) : words.noSide,
    entry: price('entry_price_scaled', entryScaled),
    stop: price('stop_price_scaled', stopScaled) ?? (wrongSide ? words.stopSide : null),
    target: price('target_price_scaled', targetScaled),
  }
}

export interface FastState {
  readonly at: SlideId
  /** Which way the last step went — the side the slide comes in from. */
  readonly way: 'forward' | 'back'
  /** The slide that refused a step, said under its answer until he changes it. */
  readonly said: SlideId | null
}

export const FIRST: FastState = { at: 'symbol', way: 'forward', said: null }

export type FastEvent =
  | { readonly type: 'forward' }
  | { readonly type: 'back' }
  /** He changed an answer: what was said of the old one goes. */
  | { readonly type: 'changed' }
  /** A draft came back: the first slide it left unanswered. */
  | { readonly type: 'resume'; readonly at: SlideId }

/** The state after one event — and whether the plan is to be saved now. */
export interface FastStep {
  readonly state: FastState
  readonly save: boolean
}

const stay = (state: FastState): FastStep => ({ state, save: false })
const open = (at: SlideId, way: FastState['way']): FastStep => stay({ at, way, said: null })

export function stepFast(state: FastState, event: FastEvent, refused: Refused): FastStep {
  switch (event.type) {
    case 'changed':
      return stay({ ...state, said: null })
    case 'resume':
      return open(event.at, 'forward')
    case 'back':
      return state.at === 'symbol' ? stay(state) : open(ASKED[ASKED.indexOf(state.at) - 1] ?? 'symbol', 'back')
    case 'forward': {
      if (refused[state.at] !== null) return stay({ ...state, said: state.at })
      if (state.at !== 'target') return open(ASKED[ASKED.indexOf(state.at) + 1] ?? 'target', 'forward')
      // An answer he went back and changed may have refused a later one (the side turned over, the stop now beyond the entry).
      const first = ASKED.find((slide) => refused[slide] !== null)
      return first === undefined ? { state: { ...state, said: null }, save: true } : stay({ at: first, way: 'back', said: first })
    }
  }
}

/**
 * **Whether the last press is open** — from the target's slide on, with the three prices read (the owner, 2026-12-17: "enabled
 * once the target is in"). Not before: the 1R target fills itself as soon as the stop is typed, and he has not seen it yet.
 */
export function lastPressOpen(at: SlideId, prices: { readonly entryScaled: number | null; readonly stopScaled: number | null; readonly targetScaled: number | null }): boolean {
  return at === 'target' && prices.entryScaled !== null && prices.stopScaled !== null && prices.targetScaled !== null
}

/** The side he pressed, as the draft keeps it: the form's own draft always holds one (Long), pressed or not. */
export const SIDE_PICKED = 'fastSide'

/** Where a draft resumes: its first slide with no answer, else the target — the texts as typed, judged again on screen. */
export function resumeAt(values: Readonly<Record<string, string | undefined>>): SlideId {
  const blank = (key: string): boolean => (values[key] ?? '').trim() === ''
  if (blank('symbol')) return 'symbol'
  if (blank(SIDE_PICKED)) return 'side'
  if (blank('entry')) return 'entry'
  return blank('stop') ? 'stop' : 'target'
}

/** What has the focus when an arrow is pressed: a box with its caret, or anything else. */
export interface Caret {
  readonly start: number | null
  readonly end: number | null
  readonly length: number
}

/**
 * **← / → walk the slides from a box only at the edge of its text** — inside it they move the caret, and over a selection they
 * close it, as everywhere. Prices run left to right on both pages, so the edge is the key's own side.
 */
export function atEdge(key: string, caret: Caret | null): boolean {
  if (caret === null) return true
  if (caret.start !== caret.end) return false
  return key === 'ArrowLeft' ? caret.start === 0 : caret.start === caret.length
}

/** **An arrow walks and never saves**: forward from the last question it does nothing — the last step is a press, Enter or a paste. */
export function arrowStep(at: SlideId, way: 1 | -1): FastEvent | null {
  if (way === -1) return { type: 'back' }
  return ASKED.slice(0, -1).some((slide) => slide === at) ? { type: 'forward' } : null
}

/** The tile ↑ or ↓ reaches from this one — the slide's tiles in one line, stopping at its ends; null for any other key. */
export function tileFrom(key: string, at: number, count: number): number | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  return Math.min(Math.max(at + (key === 'ArrowDown' ? 1 : -1), 0), count - 1)
}
