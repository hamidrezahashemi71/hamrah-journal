import { createElement, type ReactNode } from 'react'

import { parseMoneyToMinor } from '../../../../shared/money.ts'
import { sentence } from '../../../app/locale/isolate.ts'
import { lostImagesNotice } from '../draft.ts'
import { timeRefusal } from '../time.ts'

/**
 * The card picker, the card form every kind shares, drafts, and deleting a card —
 * `FARSI_COPY_REVIEW.md` §2, §3 and §9. Byte-identical to what the components said before 12b-2, with one
 * approved exception: a card with no images (D-162).
 *
 * Where an existing unit test pins a sentence, the sentence stays where the test reads it and this file
 * points at it — `lostImagesNotice`, `timeRefusal` — so nothing is written twice.
 *
 * 12b-3 added `#note`'s and `#result`'s own labels and the money refusal (§3, §5), and moved the delete dialogs'
 * shared words to `design/locale`.
 */

/** Why a money box will not read, or `null` when it reads or is empty — the parser's own sentence (D-022). */
function moneyRefusal(text: string): string | null {
  if (text.trim() === '') return null
  try {
    parseMoneyToMinor(text)
    return null
  } catch (cause: unknown) {
    return cause instanceof Error ? cause.message : `Not a money value: ${text}`
  }
}

const en = {
  actions: {
    edit: 'Edit',
    delete: 'Delete',
  },
  picker: {
    new: 'New',
    /** The picker button's accessible name: "#plan, shortcut 2". */
    shortcut: (kind: string, digit: string): string => `${kind}, shortcut ${digit}`,
  },
  /** Sentences built around a kind's label, which comes from the kind's own words. */
  kinds: {
    newTitle: (label: string): string => `New ${label.toLowerCase()}`,
    editTitle: (label: string): string => `Edit ${label.toLowerCase()}`,
    recordTitle: (label: string): string => `Record the ${label.toLowerCase()}`,
    add: (label: string): string => `Add ${label}`,
    /** The slides' way in, and their dialog's name (FAST-PLAN-1) — §179, PROPOSED; «پلن سریع» is his. */
    fast: (label: string): string => `Fast ${label.toLowerCase()}`,
    record: (label: string): string => `Record the ${label.toLowerCase()}`,
    deleteTitle: (label: string): string => `Delete this ${label.toLowerCase()}?`,
  },
  form: {
    saving: 'Saving…',
    saveChanges: 'Save changes',
    saveError: 'Could not save the card.',
  },
  fields: {
    entry: 'Entry',
    note: 'Note',
    timeframe: 'Timeframe',
    moneyHint: 'Up to two decimals, e.g. 125.50',
  },
  result: {
    profit: 'Profit',
    loss: 'Loss',
    /**
     * **Which number the box wants** (14f, D-223). MetaTrader's History `Profit` column is gross — Commission, Fee and
     * Swap are columns of their own — and the balance moves by all four. Said once, under both boxes, and
     * both are described by it; each box keeps its own format hint.
     */
    netHint: 'The net figure — in MetaTrader, Profit + Commission + Fee + Swap from the same History row.',
  },
  refuse: {
    money: (text: string): string | null => moneyRefusal(text),
  },
  when: {
    day: 'Day',
    dayHint: 'Which tab it is filed under.',
    happenedOn: 'Happened on',
    happenedOnHint: 'When it actually happened. This is what orders it and moves the balance.',
    time: 'Time',
    timeHint: '24-hour, e.g. 14:30',
    timePlaceholder: 'HH:MM',
    timeRefusal: (time: string): string => timeRefusal(time),
    /** Beside the time box: sets it to the clock (14c). */
    now: 'Now',
    /** In a small window, the folded day-and-time line's press: opens the boxes in place (UX-13 item 11-1, D-1172; FARSI §168 row 2, approved 2026-12-06). */
    change: 'Change the day and time',
  },
  /** Folding a card (14c). The chevron's names say what a press will do. */
  fold: {
    fold: 'Fold card',
    unfold: 'Unfold card',
    foldAll: 'Fold all',
    unfoldAll: 'Unfold all',
    /** UX-11 item 15 (D-1064): every card one row — his word «فشرده»; the group of the three is named by `density`. */
    compact: 'Compact',
    density: 'Card density',
  },
  /** The day's order, beside the filter (UX-10A item 2): the name says the order on screen, the hint what a press does. */
  order: {
    newest: 'Newest first',
    oldest: 'Oldest first',
    toOldest: 'Press for the day as it happened, oldest first. A card drawn under another stays under it.',
    toNewest: 'Press for the newest first. A card drawn under another stays under it.',
  },
  draft: {
    offered: (at: string): ReactNode =>
      `You have an unsaved draft from ${at}, written before this card changed somewhere else. Showing the saved card.`,
    useMine: 'Use my draft',
    discard: 'Discard it',
    restored: (at: string): ReactNode => `Restored what you had unsaved at ${at}.`,
    dismiss: 'Dismiss',
    lostImages: (count: number): string | null => lostImagesNotice(count),
  },
  delete: {
    button: 'Delete card',
    body: (images: number): ReactNode =>
      images === 0
        ? 'This deletes the card. It has no images.'
        : sentence(
            'This deletes the card and ',
            createElement('strong', null, `${String(images)} image${images === 1 ? '' : 's'}`),
            '.',
          ),
    /**
     * Replaces the shared "This cannot be undone." on this dialog only (14e, D-218): a deleted card now keeps its row
     * and its image files, and the day offers it back. An account's delete is still final and still says so.
     */
    restorable: (images: number): string =>
      images === 0
        ? 'You can restore it from this day afterwards.'
        : 'You can restore it, with its images, from this day afterwards.',
    error: 'Could not delete the card.',
  },
}

export default en
