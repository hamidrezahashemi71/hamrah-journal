import { useEffect, useEffectEvent, useState } from 'react'

import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useToast } from '../../../design/index.ts'
import { DAY_TACK_WORDS } from '../../day-tack/index.ts'
import { deleteCardPermanently, restoreCard } from './api.ts'
import { DELETION_WORDS } from './locale/index.ts'
import {
  DELETE_WINDOW_MS,
  destroyedOnTheirOwn,
  dismissIn,
  dueBatches,
  secondsLeft,
  startWindow,
  startWindowWith,
  visibleBatch,
  withoutBatch,
  type DeleteBatch,
} from './deletionWindow.ts'

/**
 * **Deleting a card, and the fifteen seconds after** (14e, D-218; the window is day 17 §2, which reverses 14g §1
 * for the common case).
 *
 * A delete soft-deletes as it always did, and then a strip counts down. At zero the card is **destroyed** — the
 * same `DELETE /api/cards/:id/permanent` 14g built, called from here instead of from a dialog he had to go and
 * find. Undo restores everything in that window.
 *
 * ## Why the timer lives here and not in the strip
 *
 * 14e's timer was inside `UndoDeleteStrip`, which was right when expiry only hid the strip. Now expiry destroys,
 * and three of the day's rules are about what happens when the strip is **not** there: dismissing it accelerates
 * nothing, several deletes are one strip with one Undo, and a card must not be saved from destruction because he
 * opened a dialog or moved to another day.
 *
 * **When it runs, and when it does not.** `deletionWindow.ts` holds the rules as pure functions; this owns the
 * clock and the requests. If the tab or the app closes before zero, **nothing is destroyed** and the card stays
 * soft-deleted — no server-side scheduler, which is what 14d §2 refused for backups. 14e's deleted-cards view is
 * where those cards live, with its own manual permanent delete.
 *
 * A card that could not be destroyed or restored is said in a toast (D-818): it outlives the strip, and the card is
 * still in the journal, deleted.
 */

export { DELETE_WINDOW_MS }

/** How often the countdown is redrawn. A second is what the strip shows; it is not the timer itself. */
const TICK_MS = 250

export interface PendingDeletion {
  /** Everything deleted inside this one window, newest last. */
  cards: readonly Card[]
  /** Whole seconds still on the clock, never below zero. */
  secondsLeft: number
}

export interface CardDeletion {
  /** The card whose confirmation is open. */
  deleting: Card | null
  /** The window the strip offers back — null when nothing is pending here, or the strip has been dismissed. */
  pending: PendingDeletion | null
  /** Moves on every delete, restore and destruction — the day's deleted list re-reads on it. */
  version: number
  ask: (card: Card) => void
  cancel: () => void
  deleted: () => void
  /** "Delete all" for the day: its confirmation is open (UX-1 item 2, D-363). */
  askingDay: boolean
  askDay: () => void
  cancelDay: () => void
  /** The day's cards were just soft-deleted, all at once: they join this place's one window, as single deletes do. */
  deletedDay: (cards: readonly Card[]) => void
  /** The day changed under the confirmation: the page re-reads it, and the confirmation states the new counts. */
  dayChanged: () => void
  restored: () => void
  /** A card destroyed from the day's deleted list: the balance does not move, but the page re-reads and re-checks it. */
  destroyed: () => void
  undo: () => void
  dismiss: () => void
}

interface CardDeletionOptions {
  /** Where the page is — account, month and day. The strip belongs to the place it was offered in. */
  place: string
  /** Another dialog is open: he has moved on. */
  busy: boolean
  /** Re-read what a delete or a restore changes — the day, the month's counts and balance, the open plans. */
  onWrite: () => void
}

export function useCardDeletion({ place, busy, onWrite }: CardDeletionOptions): CardDeletion {
  // Its own words, in the language in force: what it has to say is about deleting, which is this hook's subject.
  const words = useWords(DELETION_WORDS).strip
  const tackWords = useWords(DAY_TACK_WORDS)
  const [deleting, setDeleting] = useState<Card | null>(null)
  const [askingDay, setAskingDay] = useState(false)
  const [batches, setBatches] = useState<readonly DeleteBatch[]>([])
  const [now, setNow] = useState(() => Date.now())
  const say = useToast()
  const [version, setVersion] = useState(0)

  function wrote(): void {
    setVersion((value) => value + 1)
    onWrite()
  }

  /**
   * A window ran out: destroy its cards, **one at a time and each on its own terms**. One failure leaves that card
   * deleted-but-present and says so; it does not spare the others, which he also deleted. The journal is re-read
   * either way, because some of them did go.
   */
  const expire = useEffectEvent((due: readonly DeleteBatch[]): void => {
    setBatches((current) => due.reduce<readonly DeleteBatch[]>((rest, batch) => withoutBatch(rest, batch), current))
    void (async () => {
      let failed = false
      for (const batch of due) {
        for (const card of destroyedOnTheirOwn(batch.cards)) {
          try {
            await deleteCardPermanently(card.id)
          } catch {
            failed = true
          }
        }
      }
      if (failed) say({ key: 'card-deletion', tone: 'error', text: words.notDeleted })
      wrote()
    })()
  })

  // One interval while anything is pending: it redraws every countdown and fires the windows that have run out.
  // `Date.now()` is the authority, not a decremented counter — a background tab throttles timers, and a counter
  // would drift away from the number on screen.
  useEffect(() => {
    if (batches.length === 0) return
    const timer = window.setInterval(() => {
      const moment = Date.now()
      const { due } = dueBatches(batches, moment)
      setNow(moment)
      if (due.length > 0) expire(due)
    }, TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [batches])

  const visible = visibleBatch(batches, place, busy)

  return {
    deleting,
    pending: visible === null ? null : { cards: visible.cards, secondsLeft: secondsLeft(visible, now) },
    version,
    ask: (card) => { setDeleting(card) },
    cancel: () => { setDeleting(null) },
    /**
     * Just soft-deleted. It joins the window running **in this place**, and that window's clock restarts. A window
     * open somewhere else keeps its own clock and its own cards.
     */
    deleted: () => {
      if (deleting !== null) {
        const moment = Date.now()
        setNow(moment)
        setBatches((current) => startWindow(current, deleting, place, moment))
      }
      setDeleting(null)
      wrote()
    },
    askingDay,
    askDay: () => { setAskingDay(true) },
    cancelDay: () => { setAskingDay(false) },
    deletedDay: (cards) => {
      const moment = Date.now()
      setNow(moment)
      setBatches((current) => startWindowWith(current, cards, place, moment))
      setAskingDay(false)
      wrote()
    },
    dayChanged: () => { wrote() },
    /** A card taken back from the day's deleted list, which is not this window's business. */
    restored: () => { wrote() },
    /** Destroyed for good from the day's deleted list (23B-2): the list re-reads, and so does the reconciliation. */
    destroyed: () => { wrote() },
    /**
     * Undo: everything in this place's window comes back, and the window ends. **Each card on its own terms**, so
     * one refusal does not strand the rest, and the journal is re-read whatever happened — a partial restore that
     * nothing re-read would leave the screen saying something untrue.
     */
    undo: () => {
      if (visible === null) return
      setBatches((current) => withoutBatch(current, visible))
      void (async () => {
        let failed = false
        let untacked = false // a card whose place at the day's top was taken meanwhile comes back without it, and says so (D-1117)
        for (const card of visible.cards) {
          try {
            untacked = (await restoreCard(card.id)).tack_dropped || untacked
          } catch {
            failed = true
          }
        }
        if (untacked) say({ key: 'card-tack', tone: 'info', text: tackWords.notBack })
        if (failed) say({ key: 'card-deletion', tone: 'error', text: words.notRestored })
        wrote()
      })()
    },
    /** Close the strip. **The clock keeps running**: dismissing is not consent to destroy, and not a reprieve either. */
    dismiss: () => { setBatches((current) => dismissIn(current, place)) },
  }
}
