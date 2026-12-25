import { stopIsOnLosingSide } from '../../../../../../shared/schemas/card-rules.ts'

/**
 * **The fast plan's decisions, pure** (FAST-PLAN-1, D-1213) — «پلن سریع» draws what these say, as the context questions draw
 * `trade-context/flow.ts`'s. A slide asks one thing; its answer is judged by the plan form's own check (`refused`), never here.
 *
 * - **One forward step**: the next icon, Enter and a pasted price are the same step. A slide whose answer is refused — or not
 *   given — stays and says why; nothing is skipped in silence.
 * - **From the target, the plan's checks are asked**: with one that fails the risk slide opens with those rows alone, else the
 *   optional slides. The risk slide is left whatever its rows say — a ✖ warns, and the send dialog judges every gate again (D-769).
 * - **The three optional slides** (7–9, D-1229): each may be passed empty. The last press is open on all three; the last one
 *   goes on by itself only once it is filled. Whichever way he ends, an answer refused anywhere takes him to its slide.
 */
export const ASKED = ['symbol', 'side', 'entry', 'stop', 'target'] as const
export type AskedSlide = (typeof ASKED)[number]
/** The «لغو ساختاری» box's three parts, one a slide: the cancel and its reason, the expiry, the invalidation. */
export const OPTIONAL = ['cancel', 'expiry', 'invalidation'] as const
export type OptionalSlide = (typeof OPTIONAL)[number]
/** `risk` — the plan form's risk-and-size block, only when a check fails. */
export type SlideId = AskedSlide | 'risk' | OptionalSlide
/** Every slide in the order it is walked; `risk` is passed over when nothing fails. */
const WALK = [...ASKED, 'risk', ...OPTIONAL] as const satisfies readonly SlideId[]
export const isOptional = (at: SlideId): at is OptionalSlide => OPTIONAL.some((slide) => slide === at)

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
    risk: found.risk_pct_bp ?? found.volume_lots_hundredths ?? null,
    cancel: found.structural_cancel_price_scaled ?? found.structural_cancel_reason ?? null,
    expiry: found.plan_expiry_broker_minute ?? null,
    invalidation: found.invalidation_kind ?? found.invalidation_level_scaled ?? null,
  }
}

export interface FastState {
  readonly at: SlideId
  /** Which way the last step went — the side the slide comes in from. */
  readonly way: 'forward' | 'back'
  /** The slide that refused a step, said under its answer until he changes it. */
  readonly said: SlideId | null
  /** The target is in and the plan's checks are being asked. */
  readonly judging: boolean
  /** The rows the risk slide shows: those that failed when it opened, and any that failed since — each keeps its place. */
  readonly rows: readonly string[]
}

export const FIRST: FastState = { at: 'symbol', way: 'forward', said: null, judging: false, rows: [] }

export type FastEvent =
  | { readonly type: 'forward' }
  | { readonly type: 'back' }
  /** The last press: the plan as it stands, from an optional slide — the ones after it are left as they are. */
  | { readonly type: 'send' }
  /** A figure was pasted: the forward step, on a slide of one box alone — on the others it is a change like any other. */
  | { readonly type: 'pasted' }
  /** He changed an answer: what was said of the old one goes, and so does a judging of it. */
  | { readonly type: 'changed' }
  /** The checks answered for the plan on screen — the rows that fail, perhaps none. */
  | { readonly type: 'judged'; readonly failing: readonly string[] }
  /** A draft came back: the first slide it left unanswered. */
  | { readonly type: 'resume'; readonly at: AskedSlide }

/** The state after one event — and whether the plan is to be saved now. */
export interface FastStep {
  readonly state: FastState
  readonly save: boolean
}

const ONE_BOX: readonly SlideId[] = ['entry', 'stop', 'target', 'expiry']
const stay = (state: FastState): FastStep => ({ state, save: false })
const open = (state: FastState, at: SlideId, way: FastState['way']): FastStep => stay({ ...state, at, way, said: null, judging: false })

/** The end of the slides: the plan is saved, or the first answer refused — perhaps by an earlier one he changed since — is shown. */
function finish(state: FastState, refused: Refused): FastStep {
  const first = WALK.find((slide) => refused[slide] !== null)
  if (first === undefined) return { state: { ...state, said: null }, save: true }
  return stay({ ...state, at: first, way: first === state.at ? state.way : 'back', said: first })
}

/** @param filled whether the last slide holds an invalidation: empty, a step forward from it goes nowhere — the last press is his. */
export function stepFast(state: FastState, event: FastEvent, refused: Refused, filled = false): FastStep {
  switch (event.type) {
    case 'changed':
      return stay({ ...state, said: null, judging: false })
    case 'resume':
      return open(state, event.at, 'forward')
    case 'back':
      if (state.at === 'symbol') return stay(state)
      return open(state, state.at === 'cancel' && state.rows.length === 0 ? 'target' : (WALK[WALK.indexOf(state.at) - 1] ?? 'symbol'), 'back')
    case 'judged': {
      if (!state.judging) return stay(state)
      const judged = { ...state, rows: event.failing }
      if (event.failing.length === 0 && refused.risk === null) return open(judged, 'cancel', 'forward')
      return stay({ ...open(judged, 'risk', 'forward').state, said: refused.risk === null ? null : 'risk' })
    }
    case 'send':
      return isOptional(state.at) ? finish(state, refused) : stay(state)
    case 'pasted':
      return ONE_BOX.includes(state.at) ? stepFast(state, { type: 'forward' }, refused, filled) : stay({ ...state, said: null })
    case 'forward': {
      if (state.judging) return stay(state)
      if (refused[state.at] !== null) return stay({ ...state, said: state.at })
      if (state.at === 'invalidation') return filled ? finish(state, refused) : stay(state)
      if (state.at !== 'target') return open(state, WALK[WALK.indexOf(state.at) + 1] ?? state.at, 'forward')
      // An answer he went back and changed may have refused a later one (the side turned over, the stop now beyond the entry).
      const first = ASKED.find((slide) => refused[slide] !== null)
      return first === undefined ? stay({ ...state, said: null, judging: true }) : stay({ ...state, at: first, way: 'back', said: first })
    }
  }
}

/** The rows the risk slide keeps: those it opened with, then any that failed since, in the order they failed. */
export const keptRows = (rows: readonly string[], failing: readonly string[]): readonly string[] => {
  const added = failing.filter((id) => !rows.includes(id))
  return added.length === 0 ? rows : [...rows, ...added]
}

/**
 * **Whether the last press is open** — on the three optional slides, with the three prices read (the owner, 2026-12-25: "enabled
 * from slide 7", which replaced "once the target is in"). Not before: the target's own step asks the checks first.
 */
export function lastPressOpen(at: SlideId, prices: { readonly entryScaled: number | null; readonly stopScaled: number | null; readonly targetScaled: number | null }): boolean {
  return isOptional(at) && prices.entryScaled !== null && prices.stopScaled !== null && prices.targetScaled !== null
}

/** The side he pressed, as the draft keeps it: the form's own draft always holds one (Long), pressed or not. */
export const SIDE_PICKED = 'fastSide'

/** Where a draft resumes: its first slide with no answer, else the target — the texts as typed, judged again before the optional three. */
export function resumeAt(values: Readonly<Record<string, string | undefined>>): AskedSlide {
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
 * close it, as everywhere. A price runs left to right on both pages; «چرا» runs as its words do, and Persian starts on the right.
 */
export function atEdge(key: string, caret: Caret | null, text: 'ltr' | 'rtl' = 'ltr'): boolean {
  if (caret === null) return true
  if (caret.start !== caret.end) return false
  return key === (text === 'rtl' ? 'ArrowRight' : 'ArrowLeft') ? caret.start === 0 : caret.start === caret.length
}

/** **An arrow walks and never saves**: forward from the last slide, filled or not, it does nothing — that step is a press or Enter. */
export function arrowStep(at: SlideId, way: 1 | -1): FastEvent | null {
  if (way === -1) return { type: 'back' }
  return at === 'invalidation' ? null : { type: 'forward' }
}

/** The tile ↑ or ↓ reaches from this one — the slide's tiles in one line, stopping at its ends; null for any other key. */
export function tileFrom(key: string, at: number, count: number): number | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  return Math.min(Math.max(at + (key === 'ArrowDown' ? 1 : -1), 0), count - 1)
}
