import { z } from 'zod'

import { CONTEXT_ANSWERS, CONTEXT_QUESTIONS, type ContextAnswer, type ContextAnswers } from '../../../shared/schemas/trade-context.ts'
import type { ReadableStorage, TextDirection, WritableStorage } from '../../app/language.ts'
import type { Words } from '../../app/locale/words.ts'
import { dayStepOf } from '../cards/keymap.ts'
import type en from './locale/en.ts'

/**
 * **The five context questions' decisions, pure** (SMB7-B, D-936) — the component draws what these say, so every rule
 * the brief names is a case in `flow.test.ts`: offered once, never asked again; never while a dialog is open (order
 * entry, S5); one question per screen (P4); 1 / 2 / 3, the arrows and Esc; a skip skips the rest; the fifth answer
 * saves (his R3).
 */
export const QUESTION_COUNT = CONTEXT_QUESTIONS.length

/** What the card knows when it decides whether to show the questions at all. */
export interface AskFacts {
  /** The kind asks (the registry's `contextAsk`) — the #trade alone. */
  readonly asks: boolean
  /** MetaTrader holds it open (`isOpenTrade`, #live's own rule). */
  readonly open: boolean
  /** Its five are written — then never again (frozen, 0060). */
  readonly answered: boolean
  /** He has begun: the flow is on screen, or a draft holds an answer. */
  readonly started: boolean
  /** A dialog of the journal is open — its order entry (D-921): nothing here shows over it or beside it. */
  readonly busy: boolean
}

/**
 * **Whether the card shows the questions — the offer or the flow.** Asked once: never once answered (or skipped), never
 * on a kind that does not ask, and never while a dialog is open. Offered only while the trade is open (his R1: an
 * answer after the result is hindsight); a flow he began while it was open may still be finished after the close.
 */
export function isAsked(facts: AskFacts): boolean {
  if (!facts.asks || facts.answered || facts.busy) return false
  return facts.open || facts.started
}

/** The flow on screen: his answers so far, in order, and the question shown (0–4). */
export interface Flow {
  readonly answers: readonly ContextAnswer[]
  readonly index: number
}

/** The flow as «شروع» or «ادامه» opens it — at his next unanswered question. */
export function flowFrom(draft: readonly ContextAnswer[]): Flow {
  return { answers: draft, index: Math.min(draft.length, QUESTION_COUNT - 1) }
}

export type FlowEvent = { readonly type: 'answer'; readonly value: ContextAnswer } | { readonly type: 'back' } | { readonly type: 'forward' }

/** The flow after one event — and, when the fifth answer was just given, the five to save. */
export interface FlowStep {
  readonly flow: Flow
  readonly submit: ContextAnswers | null
}

/**
 * One step. An answer fills the question shown and moves on; the fifth one saves (R3: no confirm screen, S2). Back goes
 * one question back, never before the first; forward only over questions already answered — never into the save.
 */
export function stepFlow(flow: Flow, event: FlowEvent): FlowStep {
  if (event.type === 'back') return { flow: { ...flow, index: Math.max(0, flow.index - 1) }, submit: null }
  if (event.type === 'forward') return { flow: { ...flow, index: Math.min(flow.index + 1, flow.answers.length, QUESTION_COUNT - 1) }, submit: null }
  const answers = [...flow.answers.slice(0, flow.index), event.value, ...flow.answers.slice(flow.index + 1)]
  const next = flow.index + 1
  if (next < QUESTION_COUNT) return { flow: { answers, index: next }, submit: null }
  return { flow: { answers, index: flow.index }, submit: submissionOf(answers) }
}

/**
 * **The five as sent** — his answers in order, and SKIPPED for every question after them: a skip skips the rest (the
 * shared schema's suffix rule). From the offer with nothing answered, all five SKIPPED.
 */
export function submissionOf(answers: readonly ContextAnswer[]): ContextAnswers {
  const value = (index: number) => answers[index] ?? 'SKIPPED'
  return { fresh_move: value(0), volume: value(1), institutions: value(2), catalyst: value(3), strength: value(4) }
}

/** A key's meaning in the flow: an answer, a step, or «بعداً» (Esc). */
export type FlowKey = FlowEvent | { readonly type: 'later' }

/** 1 / 2 / 3 as typed: the characters, and the physical keys — so a Farsi layout, which types other digits, answers too. */
const ANSWER_KEYS: Readonly<Record<string, ContextAnswer>> = { 1: 'YES', 2: 'NO', 3: 'UNKNOWN' }
const ANSWER_CODES: Readonly<Record<string, ContextAnswer>> = {
  Digit1: 'YES', Digit2: 'NO', Digit3: 'UNKNOWN', Numpad1: 'YES', Numpad2: 'NO', Numpad3: 'UNKNOWN',
}

/** The arrow that steps back on this page — what the keys line names: → on a right-to-left page, ← on the other. */
export function backArrowOf(direction: TextDirection): string {
  return direction === 'rtl' ? '→' : '←'
}

/** The parts of a key press `keyOf` reads — structural, so the tests need no DOM. */
export interface PressedKey {
  readonly key: string
  readonly code?: string
}

/** The key's meaning, or null — the arrows by the page's direction, as the read screen's walk (`dayStepOf`). */
export function keyOf(pressed: PressedKey, direction: TextDirection): FlowKey | null {
  const value = ANSWER_KEYS[pressed.key] ?? ANSWER_CODES[pressed.code ?? '']
  if (value !== undefined) return { type: 'answer', value }
  if (pressed.key === 'Escape') return { type: 'later' }
  const step = dayStepOf(pressed.key, direction)
  return step === null ? null : { type: step === 1 ? 'forward' : 'back' }
}

/**
 * **His answers so far, card by card — kept in this browser until the fifth** (UX rule 4: a reload loses nothing). The
 * journal holds only the five as sent; a draft is gone once they are. A refused or unreadable store reads as no draft.
 */
export const DRAFTS_KEY = 'hamrah.contextDrafts'

const DraftsSchema = z.record(z.string(), z.array(z.enum(CONTEXT_ANSWERS)).max(QUESTION_COUNT))

export type ContextDrafts = Readonly<Record<string, readonly ContextAnswer[]>>

export const NO_DRAFTS: ContextDrafts = {}

export function readDrafts(storage: () => ReadableStorage): ContextDrafts {
  try {
    const raw = storage().getItem(DRAFTS_KEY)
    if (raw === null) return NO_DRAFTS
    const parsed = DraftsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : NO_DRAFTS
  } catch {
    return NO_DRAFTS
  }
}

export function writeDrafts(storage: () => WritableStorage, drafts: ContextDrafts): void {
  try {
    storage().setItem(DRAFTS_KEY, JSON.stringify(drafts))
  } catch {
    // The browser refused: the draft holds for this page, and a reload starts the questions again.
  }
}

/** The drafts with this card's answers — or without its entry once they are sent. */
export function withDraft(drafts: ContextDrafts, cardId: string, answers: readonly ContextAnswer[] | null): ContextDrafts {
  const rest = Object.fromEntries(Object.entries(drafts).filter(([id]) => id !== cardId))
  return answers === null || answers.length === 0 ? rest : { ...rest, [cardId]: answers }
}

/**
 * **The card's one read-only line** — «کانتکست: حرکت تازه بله · حجم خیر · …», or «کانتکست: رد شد» when he skipped all
 * five. Words for every value, never a colour or a glyph alone (law 1).
 */
export function lineOf(answers: ContextAnswers, words: Words<typeof en>): string {
  if (CONTEXT_QUESTIONS.every((question) => answers[question] === 'SKIPPED')) return words.line.allSkipped
  const parts = CONTEXT_QUESTIONS.map((question) => `${words.questions[question].short} ${words.line.answer[answers[question]]}`)
  return `${words.line.label} ${parts.join(' · ')}`
}
