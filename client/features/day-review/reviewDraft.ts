import { REVIEW_ANSWER_MAX, type DayReview, type DayReviewAnswers } from '../../../shared/schemas/day-review.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **The review form's text, kept across a reload** (UX rule 4: nothing is lost) — and the only thing of a review that
 * exists before he saves it. A draft is his typing in this browser; it is no row, it is counted by nothing, and it
 * leaves the journal's data alone (D-145: localStorage holds what the screen was doing, never a record).
 *
 * The rating is text here (`''` is "no rating"), like every other box: what he typed is what comes back.
 */
export interface ReviewTexts {
  readonly best: string
  readonly mistake: string
  readonly tomorrow: string
  readonly discipline: string
}

export const EMPTY_TEXTS: ReviewTexts = { best: '', mistake: '', tomorrow: '', discipline: '' }
const KEY_PREFIX = 'hamrah:day-review-draft:v1'
const RATINGS = ['1', '2', '3', '4', '5']

export function draftKey(accountId: string, day: string): string {
  return `${KEY_PREFIX}:${accountId}:${day}`
}

/** The form's boxes for a review already saved. */
export function textsOf(review: Pick<DayReview, 'best' | 'mistake' | 'tomorrow' | 'discipline'>): ReviewTexts {
  return { best: review.best, mistake: review.mistake, tomorrow: review.tomorrow, discipline: review.discipline === null ? '' : String(review.discipline) }
}

/**
 * What the form sends: each answer trimmed — the table holds one line with no space at either end — and the rating as
 * a number, or null for none. Null when an answer is over its 120 characters: the save is not offered at all.
 */
export function answersOf(texts: ReviewTexts): DayReviewAnswers | null {
  const [best, mistake, tomorrow] = [texts.best, texts.mistake, texts.tomorrow].map((text) => text.replace(/[\r\n]+/g, ' ').trim()) as [string, string, string]
  if ([best, mistake, tomorrow].some((text) => text.length > REVIEW_ANSWER_MAX)) return null
  return { best, mistake, tomorrow, discipline: RATINGS.includes(texts.discipline) ? Number(texts.discipline) : null }
}

/** How many characters an answer has left — negative once it is over. */
export function charactersLeft(text: string): number {
  return REVIEW_ANSWER_MAX - text.trim().length
}

/** A stored draft, or null: none, unreadable storage, or text that is not a draft. Never throws. */
export function readDraft(storage: () => ReadableStorage, key: string): ReviewTexts | null {
  try {
    const stored = storage().getItem(key)
    if (stored === null) return null
    const parsed = JSON.parse(stored) as Partial<Record<keyof ReviewTexts, unknown>>
    const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
    const [best, mistake, tomorrow, discipline] = [text(parsed.best), text(parsed.mistake), text(parsed.tomorrow), text(parsed.discipline)]
    if (best === null || mistake === null || tomorrow === null || discipline === null) return null
    return { best, mistake, tomorrow, discipline }
  } catch {
    return null
  }
}

/** Keep the draft — or, when it equals what the form opened with, forget it: an untouched form leaves nothing behind. */
export function writeDraft(storage: () => WritableStorage & { removeItem: (key: string) => void }, key: string, texts: ReviewTexts, opened: ReviewTexts): void {
  try {
    if (sameTexts(texts, opened)) storage().removeItem(key)
    else storage().setItem(key, JSON.stringify(texts))
  } catch {
    // Storage that cannot be written costs him the draft across a reload, not the text on screen.
  }
}

export function forgetDraft(storage: () => { removeItem: (key: string) => void }, key: string): void {
  try {
    storage().removeItem(key)
  } catch {
    // Nothing to forget where nothing could be kept.
  }
}

export function sameTexts(one: ReviewTexts, other: ReviewTexts): boolean {
  return one.best === other.best && one.mistake === other.mistake && one.tomorrow === other.tomorrow && one.discipline === other.discipline
}
