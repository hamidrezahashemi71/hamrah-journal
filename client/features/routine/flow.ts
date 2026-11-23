import { z } from 'zod'

import type { DayContextValue } from '../../../shared/schemas/day-context.ts'
import { StrengthSchema, type RoutineRefusal, type SkippableStep, type Strength } from '../../../shared/schemas/day-routine.ts'
import type { ReadableStorage, TextDirection, WritableStorage } from '../../app/language.ts'
import { dayStepOf, isTypingIn, type FocusedElement } from '../cards/keymap.ts'

/**
 * **«آیین پیش‌بازار»'s decisions, pure** (SMB7-C, S1–S5) — the component draws what these say and sends the writes they
 * name, so every rule of the brief is a case in `flow.test.ts`: never opened by itself (only «شروع آیین» opens it);
 * nothing drawn while a journal dialog is open — the #plan form, «ارسال», the calculator (S5, D-921); one step per screen;
 * 1 / 2 / 3, the arrows and Esc as SMB7-B's questions; the No-Trade line before the end; the skips recorded.
 *
 * The five steps are MARKET_PREP's stages: 0 before the chart (the identity, the account, the news «دیدم», the mood) ·
 * 1 the day's structure — the prep card read, «تأیید» / «تغییر», then on a trend day its strength (R1) · 2 the scenarios:
 * the prep levels' «ساخت #plan» and the one mandatory No-Trade line · 3 the morning card, offered · 4 five minutes'
 * silence, skippable — whose end, or skip, is the finish.
 */
export const ROUTINE_STEPS = ['BEFORE_CHART', 'STRUCTURE', 'SCENARIOS', 'MORNING', 'SILENCE'] as const
export type RoutineStep = (typeof ROUTINE_STEPS)[number]
export const STEP_COUNT = ROUTINE_STEPS.length
export const SILENCE_SECONDS = 5 * 60

/** What the day's top row is: nothing, the offer, the flow open, or the line of a finished routine. */
export type RoutineDraw = 'NOTHING' | 'OFFER' | 'FLOW' | 'DONE'

export interface DrawFacts {
  /** The day's routine as the journal answered it — null until read. */
  readonly view: { readonly refused: RoutineRefusal | null; readonly finished: boolean } | null
  /** A dialog of the journal is open (`useDialogOpen`). */
  readonly busy: boolean
  /** He pressed «شروع آیین» — the only way it opens. */
  readonly open: boolean
}

export function routineDraw(facts: DrawFacts): RoutineDraw {
  if (facts.view === null || facts.busy || facts.view.refused !== null) return 'NOTHING'
  if (facts.view.finished) return 'DONE'
  return facts.open ? 'FLOW' : 'OFFER'
}

/**
 * **How loud the offer is** (UX-11 item 20, his ruling 2026-11-19 17:22): one visible cue — «شروع آیین» a secondary
 * button, its words in the secondary ink — only while the broker's 10:30 is still ahead; at it and after, quiet (the
 * faint ink, the press in its line's own type). Quiet too when the journal cannot name that minute (no measured clock):
 * the cue says "before its time", which then nobody knows. A finished routine is its quiet line, never weighed here.
 */
export type RoutineWeight = 'CUE' | 'QUIET'

export const routineWeight = (deadlineAt: string | null, nowMs: number): RoutineWeight =>
  deadlineAt !== null && nowMs < Date.parse(deadlineAt) ? 'CUE' : 'QUIET'

/** Step 1's three screens: the reading to confirm, the three calls, the trend's strength. */
export type StructureSub = 'READ' | 'CHANGE' | 'STRENGTH'

export interface RoutineState {
  readonly step: number
  readonly sub: StructureSub
  readonly seen: boolean
  /** Step 1 was answered — the call in force (or made) and, with a prep card, «تأیید پرپ». */
  readonly trend: DayContextValue | null
  readonly strength: Strength | null
  readonly morning: 'MADE' | 'SKIPPED' | null
  /** When the five minutes began, his clock's instant; null until step 4 is reached. */
  readonly silenceFrom: string | null
  /** His No-Trade line, as the box holds it — prefilled with MARKET_PREP's sentence. */
  readonly line: string
}

export const freshRoutine = (line: string): RoutineState => ({ step: 0, sub: 'READ', seen: false, trend: null, strength: null, morning: null, silenceFrom: null, line })

/** What the day holds when the flow decides. */
export interface StepFacts {
  /** The trend to confirm: the prep card's (his call, else SIG-A's, else the indicator's), else his call, else SIG-A's. */
  readonly proposed: DayContextValue | null
  /** His CTX-1 call in force, if he made one. */
  readonly called: DayContextValue | null
  /** A prep card waits for «تأیید پرپ». */
  readonly prepUnconfirmed: boolean
  /** The day's routine row holds its No-Trade note. */
  readonly noTradeWritten: boolean
}

const CALLS: readonly DayContextValue[] = ['UP', 'DOWN', 'RANGE']
const isTrend = (value: DayContextValue | null): boolean => value === 'UP' || value === 'DOWN'

/** Step 1 opens on the reading when there is one to confirm, else on the three calls (S1's fallback slides). */
export const firstSubOf = (facts: StepFacts): StructureSub => (facts.proposed === null ? 'CHANGE' : 'READ')

/** A write a press asks for: the component sends it and, once answered, hands it back to `settle`. */
export type RoutineEffect =
  | { readonly type: 'STRUCTURE'; readonly trend: DayContextValue; readonly call: DayContextValue | null; readonly confirmPrep: boolean }
  | { readonly type: 'NO_TRADE'; readonly body: string }
  | { readonly type: 'MORNING' }
  | { readonly type: 'FINISH'; readonly skipped: readonly SkippableStep[]; readonly strength: Strength | null }

export interface RoutinePress {
  readonly state: RoutineState
  readonly effect: RoutineEffect | null
}

const stay = (state: RoutineState): RoutinePress => ({ state, effect: null })

/** The structure he settled on: written as his call only when it is not already the call in force. */
const structure = (state: RoutineState, facts: StepFacts, trend: DayContextValue): RoutinePress =>
  ({ state, effect: { type: 'STRUCTURE', trend, call: trend === facts.called ? null : trend, confirmPrep: facts.prepUnconfirmed } })

/** **His 1, 2 or 3 on the step shown** — a key or a press of the button with that number. */
export function choose(state: RoutineState, facts: StepFacts, n: 1 | 2 | 3): RoutinePress {
  if (state.step === 0) return n === 1 ? stay({ ...state, seen: true, step: 1, sub: firstSubOf(facts) }) : stay(state)
  if (state.step === 1) {
    if (state.sub === 'READ') return n === 1 && facts.proposed !== null ? structure(state, facts, facts.proposed) : n === 2 ? stay({ ...state, sub: 'CHANGE' }) : stay(state)
    if (state.sub === 'CHANGE') return structure(state, facts, CALLS[n - 1] ?? 'RANGE')
    return n === 3 ? stay(state) : stay({ ...state, strength: n === 1 ? 'STRONG' : 'WEAK', step: 2 })
  }
  if (state.step === 2) {
    if (n !== 1) return stay(state)
    if (facts.noTradeWritten) return stay({ ...state, step: 3 })
    return state.line.trim() === '' ? stay(state) : { state, effect: { type: 'NO_TRADE', body: state.line.trim() } }
  }
  if (state.step === 3) return n === 1 ? { state, effect: { type: 'MORNING' } } : n === 2 ? stay({ ...state, morning: 'SKIPPED', step: 4 }) : stay(state)
  return n === 2 ? { state, effect: finishOf(state, true) } : stay(state)
}

/** The finish: the morning card passed by unless it was made, the silence when he skipped it — in the flow's order. */
export function finishOf(state: RoutineState, silenceSkipped: boolean): RoutineEffect {
  const skipped: SkippableStep[] = [...(state.morning === 'MADE' ? [] : ['MORNING' as const]), ...(silenceSkipped ? ['SILENCE' as const] : [])]
  return { type: 'FINISH', skipped, strength: isTrend(state.trend) ? state.strength : null }
}

/** **The flow after a write the journal accepted.** A range day asks no strength; a trend day asks it next. */
export function settle(state: RoutineState, effect: RoutineEffect): RoutineState {
  if (effect.type === 'STRUCTURE') return isTrend(effect.trend) ? { ...state, trend: effect.trend, sub: 'STRENGTH' } : { ...state, trend: effect.trend, strength: null, step: 2 }
  if (effect.type === 'NO_TRADE') return { ...state, step: 3 }
  if (effect.type === 'MORNING') return { ...state, morning: 'MADE', step: 4 }
  return state
}

/** Whether a step is behind him — the arrow forward passes only over those, never into the finish. */
export function isStepDone(state: RoutineState, facts: StepFacts, step: number): boolean {
  if (step === 0) return state.seen
  if (step === 1) return state.trend !== null && (!isTrend(state.trend) || state.strength !== null)
  if (step === 2) return facts.noTradeWritten
  if (step === 3) return state.morning !== null
  return false
}

export function stepBack(state: RoutineState, facts: StepFacts): RoutineState {
  const step = Math.max(0, state.step - 1)
  return { ...state, step, sub: step === 1 ? firstSubOf(facts) : state.sub }
}

export function stepForward(state: RoutineState, facts: StepFacts): RoutineState {
  if (!isStepDone(state, facts, state.step)) return state
  const step = Math.min(STEP_COUNT - 1, state.step + 1)
  return { ...state, step, sub: step === 1 ? firstSubOf(facts) : state.sub }
}

/** A key's meaning in the flow. */
export type RoutineKey = { readonly type: 'choose'; readonly n: 1 | 2 | 3 } | { readonly type: 'back' } | { readonly type: 'forward' } | { readonly type: 'later' }

const DIGITS: Readonly<Record<string, 1 | 2 | 3>> = { 1: 1, 2: 2, 3: 3, Digit1: 1, Digit2: 2, Digit3: 3, Numpad1: 1, Numpad2: 2, Numpad3: 3 }

export interface PressedKey {
  readonly key: string
  readonly code?: string
  /** Where the focus is: a key typed into the No-Trade box is the box's, all but Esc. */
  readonly target?: FocusedElement | null
}

export function routineKeyOf(pressed: PressedKey, direction: TextDirection): RoutineKey | null {
  if (pressed.key === 'Escape') return { type: 'later' }
  if (isTypingIn(pressed.target)) return null
  const n = DIGITS[pressed.key] ?? DIGITS[pressed.code ?? '']
  if (n !== undefined) return { type: 'choose', n }
  const step = dayStepOf(pressed.key, direction)
  return step === null ? null : { type: step === 1 ? 'forward' : 'back' }
}

/** Seconds of silence left, at `nowMs` — never below zero. */
export const silenceLeft = (from: string, nowMs: number): number => Math.max(0, SILENCE_SECONDS - Math.floor((nowMs - Date.parse(from)) / 1000))

/** `4:07` — the countdown, Latin digits. */
export const minutesText = (seconds: number): string => `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`

/**
 * **Where he was, kept in this browser until the finish** (UX rule 4: a reload loses nothing) — per account and day.
 * The journal holds only what he wrote; a refused or unreadable store reads as no draft.
 */
export const DRAFTS_KEY = 'hamrah.routineDrafts'

const StateSchema = z.strictObject({
  step: z.int().min(0).max(STEP_COUNT - 1),
  sub: z.enum(['READ', 'CHANGE', 'STRENGTH']),
  seen: z.boolean(),
  trend: z.enum(['UP', 'DOWN', 'RANGE']).nullable(),
  strength: StrengthSchema.nullable(),
  morning: z.enum(['MADE', 'SKIPPED']).nullable(),
  silenceFrom: z.string().nullable(),
  line: z.string(),
})
const DraftsSchema = z.record(z.string(), StateSchema)

export const draftKeyOf = (accountId: string, day: string): string => `${accountId}/${day}`

export function readDraft(storage: () => ReadableStorage, key: string): RoutineState | null {
  try {
    const raw = storage().getItem(DRAFTS_KEY)
    if (raw === null) return null
    const parsed = DraftsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? (parsed.data[key] ?? null) : null
  } catch {
    return null
  }
}

/** This day's draft written — or taken out (`null`, after the finish) — the other days' left as they are. */
export function writeDraft(storage: () => ReadableStorage & WritableStorage, key: string, state: RoutineState | null): void {
  try {
    const raw = storage().getItem(DRAFTS_KEY)
    const parsed = raw === null ? null : DraftsSchema.safeParse(JSON.parse(raw))
    const rest = Object.fromEntries(Object.entries(parsed?.success === true ? parsed.data : {}).filter(([one]) => one !== key))
    storage().setItem(DRAFTS_KEY, JSON.stringify(state === null ? rest : { ...rest, [key]: state }))
  } catch {
    // The browser refused: the place holds for this page, and a reload starts the routine again.
  }
}
