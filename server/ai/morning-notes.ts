import type { EveningRefusal, MorningRefusal } from '../../shared/ai/wire.ts'

/**
 * **Why today's morning card — or evening draft — was not made, per account and broker day, in memory** (AI-1B, D-807;
 * AI-1C, D-827): the box's one line, and what a pass reads to leave a refusal standing for the day. A restart forgets
 * it, and the next tick inside the window asks again: harmless — the question row, not this, says it was asked for.
 */
export type Notes<T> = Map<string, T>
export type MorningNotes = Notes<MorningRefusal>
export type EveningNotes = Notes<EveningRefusal>

const keyOf = (accountId: string, day: string): string => `${accountId}|${day}`

export function noteOf<T>(notes: Notes<T> | undefined, accountId: string, day: string): T | null {
  return notes?.get(keyOf(accountId, day)) ?? null
}

export function setNote<T>(notes: Notes<T>, accountId: string, day: string, refusal: T | null): void {
  if (refusal === null) notes.delete(keyOf(accountId, day))
  else notes.set(keyOf(accountId, day), refusal)
}

export const morningNoteOf: (notes: MorningNotes | undefined, accountId: string, day: string) => MorningRefusal | null = noteOf
export const noteMorning: (notes: MorningNotes, accountId: string, day: string, refusal: MorningRefusal | null) => void = setNote
