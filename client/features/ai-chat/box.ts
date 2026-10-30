import { EVENING_MARK } from '../../../shared/ai/evening.ts'
import { AI_KEY_WARN_DAYS } from '../../../shared/ai/key.ts'
import { morningSymbolOf, type MorningZone } from '../../../shared/ai/morning.ts'
import { parseScenario, scenarioSeedOf, withoutScenarioBlock, type Scenario } from '../../../shared/ai/scenario.ts'
import { decimalProblem, parsePriceToScaled } from '../../../shared/price.ts'
import type { AiRefusal, AiToday, EveningRefusal, MorningRefusal } from '../../../shared/ai/wire.ts'
import type { AiGate, AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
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
 * «ساخت #plan»'s starting values: the scenario's symbol, side and three prices at the instrument's scale, its trigger
 * and invalidation as the plan's text, and the analysis it was saved as when it was. Null — and no button — when the
 * symbol is not one this account defines, or a price does not read at its scale (`scenarioSeedOf`).
 */
export function planSeedOf(
  scenario: Scenario,
  priceScaleOf: (symbol: string) => number | null,
  analysisCardId: string | null,
  labels: { readonly trigger: string; readonly invalidation: string },
): CardSeed | null {
  const scale = priceScaleOf(scenario.symbol)
  const seed = scale === null ? null : scenarioSeedOf(scenario, scale)
  if (seed === null) return null
  return {
    symbol: seed.symbol,
    direction: seed.direction,
    entry_price_scaled: seed.entry_price_scaled,
    stop_price_scaled: seed.stop_price_scaled,
    target_price_scaled: seed.target_price_scaled,
    body: `${labels.trigger}: ${seed.trigger}\n${labels.invalidation}: ${seed.invalidation}`,
    ...(analysisCardId === null ? {} : { analysis_card_id: analysisCardId }),
  }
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
 * «ساخت #plan» from a morning zone (owner's ruling 2026-10-28): the symbol, the zone's level as the entry — side, stop
 * and target left empty, his to decide — the zone named in the plan's text, and the analysis the card was saved as.
 * Null, and no button, when the level does not read at the instrument's scale.
 */
export function zoneSeedOf(zone: MorningZone, symbol: string, priceScale: number, analysisCardId: string | null, sourceLabel: string): CardSeed | null {
  if (decimalProblem(zone.level, priceScale) !== null) return null
  return {
    symbol,
    entry_price_scaled: parsePriceToScaled(zone.level, priceScale),
    body: `${sourceLabel}: ${zone.level} (${zone.low}–${zone.high})`,
    ...(analysisCardId === null ? {} : { analysis_card_id: analysisCardId }),
  }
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

export const AI_BOX_KEY = 'hamrah.aiBox'
const draftKeyOf = (accountId: string, day: string): string => `hamrah.aiDraft.${accountId}.${day}`

/** Open or folded, per browser — open by default: the box is where he asks. */
export function readAiOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(AI_BOX_KEY) !== 'folded'
  } catch {
    return true
  }
}

export function writeAiOpen(storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(AI_BOX_KEY, open ? 'open' : 'folded')
  } catch {
    // The browser refused: the box still opens or folds, and opens again on the next load.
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
