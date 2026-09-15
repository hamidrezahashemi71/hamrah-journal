import { createElement, type ReactNode } from 'react'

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
 */
const en = {
  actions: {
    edit: 'Edit',
    delete: 'Delete',
  },
  picker: {
    new: 'New',
    /** The picker button's accessible name: "#plan, shortcut 2". */
    shortcut: (hashtag: string, digit: string): string => `${hashtag}, shortcut ${digit}`,
  },
  /** Sentences built around a kind's label, which comes from the kind's own words. */
  kinds: {
    newTitle: (label: string): string => `New ${label.toLowerCase()}`,
    editTitle: (label: string): string => `Edit ${label.toLowerCase()}`,
    recordTitle: (label: string): string => `Record the ${label.toLowerCase()}`,
    add: (label: string): string => `Add ${label}`,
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
    timeframe: 'Timeframe',
    moneyHint: 'Up to two decimals, e.g. 125.50',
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
    keep: 'Keep it',
    deleting: 'Deleting…',
    button: 'Delete card',
    counting: 'Counting what this would remove…',
    body: (images: number): ReactNode =>
      images === 0
        ? 'This deletes the card. It has no images.'
        : sentence(
            'This deletes the card and ',
            createElement('strong', null, `${String(images)} image${images === 1 ? '' : 's'}`),
            ', including the image files on disk.',
          ),
    cannotUndo: 'This cannot be undone.',
    countError: 'Could not count what this would remove:',
    error: 'Could not delete the card.',
  },
}

export default en
