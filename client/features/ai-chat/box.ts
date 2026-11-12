import { EVENING_MARK } from '../../../shared/ai/evening.ts'
import { AI_KEY_WARN_DAYS } from '../../../shared/ai/key.ts'
import { morningSymbolOf } from '../../../shared/ai/morning.ts'
import { parseScenario, withoutScenarioBlock, type Scenario } from '../../../shared/ai/scenario.ts'
import type { AiRefusal, AiToday, EveningRefusal, MorningRefusal } from '../../../shared/ai/wire.ts'
import type { AiGate, AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type AiChatWordsOf from './locale/en.ts'

type AiChatWords = typeof AiChatWordsOf

/**
 * **What «گفت‌وگو»'s box shows, worked out from what the server said** (AI-1A). Pure, so every state the box can be in
 * is a test, not a screen to click through. The server judges again before every call: a box that thinks it is open
 * is still refused by a closed gate.
 */
export interface BoxView {
  /** Why the input is off — or null while he may ask. The thread stays readable either way. */
  readonly reason: AiRefusal | null
  /** The gate he would ask under, while open. */
  readonly gate: AiGate | null
  /** Days until the key expires, from 7 days out; null otherwise. */
  readonly expiresIn: number | null
  readonly canSend: boolean
}

export function boxView(today: AiToday | null, sending: boolean): BoxView {
  if (today === null) return { reason: null, gate: null, expiresIn: null, canSend: false }
  const key = today.key
  const expiresIn = key.set && key.days_left >= 0 && key.days_left <= AI_KEY_WARN_DAYS ? key.days_left : null
  if (today.day === null) return { reason: 'NO_DAY', gate: null, expiresIn, canSend: false }
  if (!today.verdict.open) return { reason: today.verdict.reason, gate: null, expiresIn, canSend: false }
  return { reason: sending ? 'BUSY' : null, gate: today.verdict.gate, expiresIn, canSend: !sending }
}

/**
 * **The server is running other code than this page was built from** (AI-1B item 00, D-804; owner 2026-10-28 23:11):
 * the page's baked commit against the one `/api/health` says the process loaded. An old server without a route reads
 * as a missing key or a box that will not load; this is what tells him to restart. Unknown on either side says nothing.
 */
export function serverOlderThanPage(pageCommit: string | null, serverCommit: string | null): boolean {
  return pageCommit !== null && serverCommit !== null && pageCommit !== serverCommit
}

/** Tokens as he reads them: Latin digits, grouped — «12,400» — built from the integer, never through a locale (D-144). */
export const tokens = (count: number): string => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** An answer as the box draws it: the Farsi, and the scenario when its block reads. */
export function answerOf(message: Pick<AiMessage, 'body'>): { readonly text: string; readonly scenario: Scenario | null } {
  return { text: withoutScenarioBlock(message.body), scenario: parseScenario(message.body) }
}

/**
 * **The symbol of a morning answer** (AI-1B, D-807): the answer that follows the morning card's question row names the
 * question's symbol. Null for every other answer — those are drawn as AI-1A's.
 */
export function morningSymbolBefore(thread: readonly Pick<AiMessage, 'role' | 'body'>[], index: number): string | null {
  const question = thread[index - 1]
  return thread[index]?.role === 'AI' && question?.role === 'USER' ? morningSymbolOf(question.body) : null
}

/**
 * **The line a refused question leaves under the composer** — its reason, or, when a `#N-7K3QM` in it named no card of
 * this account (NOTE-1B, D-975), the line that says which: the send was held, nothing guessed, his text kept.
 */
export function refusedLine(event: { readonly reason: AiRefusal | 'KEY' | 'CREDIT' | 'OTHER'; readonly refs?: readonly string[] | undefined }, words: Pick<AiChatWords, 'reasons' | 'unknownRefs'>): string {
  const refs = event.refs ?? []
  return refs.length > 0 ? words.unknownRefs(refs.map((ref) => `#${ref}`).join(', ')) : words.reasons[event.reason]
}

/** The box's one line when a morning card was not made: AI-1A's words for the gate's reasons, the card's own for the rest. */
export function morningRefusalText(refusal: MorningRefusal, words: Pick<AiChatWords, 'reasons' | 'morning'>): string {
  const own = words.morning.reasons
  switch (refusal.reason) {
    case 'NO_BARS': return own.NO_BARS(refusal.figure)
    case 'INVENTED': return own.INVENTED(refusal.figure)
    case 'NOT_MORNING':
    case 'NO_LOGIN':
    case 'NO_SYMBOL':
    case 'BUDGET_SHORT':
    case 'UNREADABLE':
    case 'NO_SOURCE': return own[refusal.reason]
    default: return words.reasons[refusal.reason]
  }
}

/** The evening draft's question row (AI-1C, D-827): the server's mark, never his words. */
export const isEveningMark = (message: Pick<AiMessage, 'role' | 'body'>): boolean => message.role === 'USER' && message.body === EVENING_MARK

/** Whether this row is the evening draft's answer: the answer that follows its mark. */
export function eveningAnswerAt(thread: readonly Pick<AiMessage, 'role' | 'body'>[], index: number): boolean {
  const question = thread[index - 1]
  return thread[index]?.role === 'AI' && question !== undefined && isEveningMark(question)
}

/**
 * «پیش‌نویس مرور» is offered once the day is ended with «پایان روز» and the box may be asked — under EVENING, or ANY
 * with the gates off. The server judges it all again; this only keeps the button from offering a sure refusal.
 */
export function eveningOpen(view: BoxView, today: Pick<AiToday, 'dayEnded'> | null): boolean {
  return view.canSend && today?.dayEnded === true && (view.gate === 'EVENING' || view.gate === 'ANY')
}

/** The box's one line when an evening draft was not made: AI-1A's words for the gate's reasons, the draft's own for the rest. */
export function eveningRefusalText(refusal: EveningRefusal, words: Pick<AiChatWords, 'reasons' | 'evening'>): string {
  const own = words.evening.reasons
  switch (refusal.reason) {
    case 'INVENTED': return own.INVENTED(refusal.figure)
    case 'NOT_ENDED':
    case 'NOT_EVENING':
    case 'NO_CARDS':
    case 'BUDGET_SHORT':
    case 'REFS':
    case 'UNREADABLE': return own[refusal.reason]
    default: return words.reasons[refusal.reason]
  }
}

/**
 * **The chat panel open or closed, per browser** (UX-7 item 5, D-850) — closed by default: a panel over the day is
 * something he opens, never something a first load puts in front of him. Its own key: the old box's `hamrah.aiBox`
 * («open» by default) meant a box beside the day, not a modal over it.
 */
export const AI_PANEL_KEY = 'hamrah.aiPanel'
const draftKeyOf = (accountId: string, day: string): string => `hamrah.aiDraft.${accountId}.${day}`

export function readAiPanelOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(AI_PANEL_KEY) === 'open'
  } catch {
    return false
  }
}

export function writeAiPanelOpen(storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(AI_PANEL_KEY, open ? 'open' : 'closed')
  } catch {
    // The browser refused: the panel still opens or closes, and is closed again on the next load.
  }
}

/** The question he is writing survives a reload, per account and day (UX rule 4). */
export function readAiDraft(storage: () => ReadableStorage, accountId: string, day: string): string {
  try {
    return storage().getItem(draftKeyOf(accountId, day)) ?? ''
  } catch {
    return ''
  }
}

export function writeAiDraft(storage: () => WritableStorage & { removeItem: (key: string) => void }, accountId: string, day: string, text: string): void {
  try {
    if (text === '') storage().removeItem(draftKeyOf(accountId, day))
    else storage().setItem(draftKeyOf(accountId, day), text)
  } catch {
    // The browser refused: the text stays on screen until the page goes.
  }
}
