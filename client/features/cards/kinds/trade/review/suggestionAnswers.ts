import { z } from 'zod'

import { MISTAKE_IDS, type MistakeId } from '../../../../../../shared/mistakes/index.ts'
import type { MistakeSuspect } from '../../../../../../shared/mistakes/suspects/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { mistakeTagsOf, type MistakeTags } from '../../../../../../shared/schemas/trade-review.ts'
import type { ReadableStorage, WritableStorage } from '../../../../../app/language.ts'

/**
 * **Which suggestions he has answered, card by card — kept in this browser** (SMB7-A, D-928; the owner's plan-mode
 * ruling R3: the tag he accepts is the only thing written to the journal). Both answers count: «نه» is remembered so the
 * card never asks again, and so is «ثبت این اشتباه», so a tag he later takes off in the form is not offered back.
 *
 * Another browser, or site data cleared, asks once more — the price of keeping it out of the journal file, said in R3.
 * A refused or unreadable store never breaks the card: it reads as nothing answered, and the suggestion is still shown.
 */
export const ANSWERS_KEY = 'hamrah.mistakeSuggestions'

const AnswersSchema = z.record(z.string(), z.array(z.enum(MISTAKE_IDS)))

export type SuggestionAnswers = Readonly<Record<string, readonly MistakeId[]>>

export const NO_ANSWERS: SuggestionAnswers = {}

export function readAnswers(storage: () => ReadableStorage): SuggestionAnswers {
  try {
    const raw = storage().getItem(ANSWERS_KEY)
    if (raw === null) return NO_ANSWERS
    const parsed = AnswersSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : NO_ANSWERS
  } catch {
    return NO_ANSWERS
  }
}

export function writeAnswers(storage: () => WritableStorage, answers: SuggestionAnswers): void {
  try {
    storage().setItem(ANSWERS_KEY, JSON.stringify(answers))
  } catch {
    // The browser refused: the answer holds for this page, and the card asks again on the next load.
  }
}

/** The answers with one more — the same object when it was already there. */
export function withAnswer(answers: SuggestionAnswers, cardId: string, mistake: MistakeId): SuggestionAnswers {
  const had = answers[cardId] ?? []
  return had.includes(mistake) ? answers : { ...answers, [cardId]: [...had, mistake] }
}

/** The card's suggestions he has not answered yet, in the day read's order. */
export function pendingOf(suspects: readonly MistakeSuspect[], cardId: string, answers: SuggestionAnswers): MistakeSuspect[] {
  const answered = answers[cardId] ?? []
  return suspects.filter((one) => one.card_id === cardId && !answered.includes(one.mistake))
}

/** **His press, as the card's ordinary save** — the tags he had and this one, in the registry's order; nothing else. */
export function acceptPatch(card: Pick<Card, 'mistake_tags'>, mistake: MistakeId): { readonly mistake_tags: MistakeTags | null } {
  return { mistake_tags: mistakeTagsOf([...(card.mistake_tags ?? []), mistake]) }
}
