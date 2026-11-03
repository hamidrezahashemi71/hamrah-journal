import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **The fifteen-second windows, as pure state** (day 17 §2) — no timers, no fetches, so every rule about *when* a
 * card is destroyed is a unit test rather than something only an e2e run can reach (`deletionWindow.test.ts`).
 *
 * Extracted after `data-integrity-reviewer` found two ways a card could be lost or kept by accident, both of which
 * were invisible in the hook that owned the timer, and both of which are now cases below.
 */

/** The window before a deleted card is destroyed. 15 s: the owner's number (day 17 §2), down from 14e's 20 s strip. */
export const DELETE_WINDOW_MS = 15_000

export interface DeleteBatch {
  /** Everything deleted inside this one window, newest last. */
  readonly cards: readonly Card[]
  /** The account, month and day it was deleted in — where its strip belongs. */
  readonly place: string
  readonly endsAt: number
  /** He closed the strip. The clock is not affected: dismissing is not consent, and not a reprieve. */
  readonly dismissed: boolean
}

/**
 * A card has just been soft-deleted.
 *
 * It **joins the open window of the place it was deleted in**, and that window's clock restarts — so the card
 * deleted last gets the same fifteen seconds as the card deleted first, and three deletes are one strip.
 *
 * **A window somewhere else is left exactly as it is.** It is not replaced and not cancelled: deleting a card on
 * today's tab must not save yesterday's card from a window that was already running, which is the whole reason
 * this is a list and not one batch (`data-integrity-reviewer`, day 17).
 */
export function startWindow(
  batches: readonly DeleteBatch[],
  card: Card,
  place: string,
  now: number,
  windowMs: number = DELETE_WINDOW_MS,
): DeleteBatch[] {
  const joining = batches.find((batch) => batch.place === place)
  const rest = batches.filter((batch) => batch.place !== place)
  return [
    ...rest,
    { cards: [...(joining?.cards ?? []), card], place, endsAt: now + windowMs, dismissed: false },
  ]
}

/**
 * Several cards soft-deleted at once — "delete all" for a day (UX-1 item 2, D-363). Exactly as if each had been deleted
 * in turn at the same instant: they join this place's window, and nothing elsewhere moves.
 */
export function startWindowWith(
  batches: readonly DeleteBatch[],
  cards: readonly Card[],
  place: string,
  now: number,
  windowMs: number = DELETE_WINDOW_MS,
): DeleteBatch[] {
  return cards.reduce<DeleteBatch[]>((current, card) => startWindow(current, card, place, now, windowMs), [...batches])
}

/** Which windows have run out, and which are still running. Every window, wherever it was opened. */
export function dueBatches(
  batches: readonly DeleteBatch[],
  now: number,
): { due: DeleteBatch[]; waiting: DeleteBatch[] } {
  return {
    due: batches.filter((batch) => now >= batch.endsAt),
    waiting: batches.filter((batch) => now < batch.endsAt),
  }
}

/** The window whose strip belongs on screen now, or null — hidden by a dialog, by a dismissal, or by being elsewhere. */
export function visibleBatch(batches: readonly DeleteBatch[], place: string, busy: boolean): DeleteBatch | null {
  if (busy) return null
  return batches.find((batch) => batch.place === place && !batch.dismissed) ?? null
}

/** Close the strip in this place. The window keeps running. */
export function dismissIn(batches: readonly DeleteBatch[], place: string): DeleteBatch[] {
  return batches.map((batch) => (batch.place === place ? { ...batch, dismissed: true } : batch))
}

/** Take a window out of the list — it was undone, or it has been dealt with. */
export function withoutBatch(batches: readonly DeleteBatch[], batch: DeleteBatch): DeleteBatch[] {
  return batches.filter((each) => each !== batch)
}

/**
 * **The cards a destroy must ask for itself** (LIVE-1; `data-integrity-reviewer`'s m3): a #live whose trade is destroyed
 * in the same go goes with it by the 0057 CASCADE, so asking for it again would answer 404 and report a failure that did
 * not happen. Everything else, each on its own terms.
 */
export function destroyedOnTheirOwn<T extends Pick<Card, 'id' | 'live_of_card_id'>>(cards: readonly T[]): T[] {
  const ids = new Set(cards.map((card) => card.id))
  return cards.filter((card) => card.live_of_card_id === null || !ids.has(card.live_of_card_id))
}

/** Whole seconds still on the clock, never below zero. */
export function secondsLeft(batch: DeleteBatch, now: number): number {
  return Math.max(0, Math.ceil((batch.endsAt - now) / 1000))
}
