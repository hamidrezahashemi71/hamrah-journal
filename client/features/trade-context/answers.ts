import { createContext, useContext } from 'react'

import { answersOf, type ContextAnswers, type TradeContextRow } from '../../../shared/schemas/trade-context.ts'

/**
 * **Each of the day's trades' five context answers** (SMB7-B, D-935) — the day read's `context_answers`, keyed by card id.
 * A context, as the entry stamps are: `DayRead` provides it; with no provider (or an older server) no card has any.
 */
export type ContextAnswersByCard = Readonly<Record<string, ContextAnswers>>

export const NO_CONTEXT_ANSWERS: ContextAnswersByCard = {}

export const ContextAnswersContext = createContext<ContextAnswersByCard>(NO_CONTEXT_ANSWERS)

/** The day read's rows, by card. */
export function answersByCard(rows: readonly TradeContextRow[] | undefined): ContextAnswersByCard {
  return rows === undefined ? NO_CONTEXT_ANSWERS : Object.fromEntries(rows.map((row) => [row.card_id, answersOf(row)]))
}

export function useContextAnswers(cardId: string): ContextAnswers | null {
  return useContext(ContextAnswersContext)[cardId] ?? null
}
