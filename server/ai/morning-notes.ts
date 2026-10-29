import type { MorningRefusal } from '../../shared/ai/wire.ts'

/**
 * **Why today's morning card was not made, per account and broker day — in memory** (AI-1B, D-807): the box's one line,
 * and what the pass reads to leave a refusal standing for the day. A restart forgets it, and the next tick inside the
 * window asks again: harmless — the question row, not this, is what says the card was asked for.
 */
export type MorningNotes = Map<string, MorningRefusal>

const keyOf = (accountId: string, day: string): string => `${accountId}|${day}`

export function morningNoteOf(notes: MorningNotes | undefined, accountId: string, day: string): MorningRefusal | null {
  return notes?.get(keyOf(accountId, day)) ?? null
}

export function noteMorning(notes: MorningNotes, accountId: string, day: string, refusal: MorningRefusal | null): void {
  if (refusal === null) notes.delete(keyOf(accountId, day))
  else notes.set(keyOf(accountId, day), refusal)
}
