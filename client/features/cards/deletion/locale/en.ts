import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/** The way back from a delete (14e, D-218) — the strip after a delete, and a day's deleted cards. */
const en = {
  /** The countdown after a delete (day 17 §2): fifteen seconds, then the card is destroyed. */
  strip: {
    oneDeleted: (hashtag: string, time: string, seconds: number): ReactNode =>
      sentence('Deleted ', ltr(hashtag), ' at ', ltr(time), ' — gone for good in ', ltr(String(seconds)), 's.'),
    manyDeleted: (count: number, seconds: number): ReactNode =>
      sentence(ltr(String(count)), ' cards deleted — gone for good in ', ltr(String(seconds)), 's.'),
    undo: 'Undo',
    dismiss: 'Dismiss',
    /** The window ran out and the card could not be destroyed: it is still here, still deleted. */
    notDeleted: 'A card could not be deleted for good. It is still in the deleted cards for its day.',
    notRestored: 'A card could not be brought back. It is still in the deleted cards for its day.',
    restoring: 'Restoring…',
    error: 'Could not restore the card.',
  },
  day: {
    count: (count: number): ReactNode => sentence(ltr(String(count)), ` deleted card${count === 1 ? '' : 's'}`),
    list: 'Deleted cards on this day',
    marker: 'Deleted',
    restore: 'Restore',
    /** The selection, and what it would destroy in one press (day 17 §3). */
    selectedCount: (count: number): ReactNode => sentence(ltr(String(count)), ' selected'),
    /** Its own words, so one view never offers two controls reading the same thing. */
    deleteSelected: 'Delete selected permanently…',
  },
  /**
   * **"Delete all" for the day** (UX-1 item 2, D-363) — `FARSI_COPY_REVIEW.md` §36, **PROPOSED**. The counts are the
   * day's own; the window and its undo are the strip's, so the sentence says what the strip will do.
   */
  wholeDay: {
    open: 'Delete all',
    openLabel: (count: number): string => `Delete all ${String(count)} cards of this day…`,
    title: (day: string): ReactNode => sentence('Delete every card of ', ltr(day), '?'),
    body: (cards: number, images: number): ReactNode =>
      images === 0
        ? sentence('This deletes ', ltr(String(cards)), ` card${cards === 1 ? '' : 's'}. ${cards === 1 ? 'It has' : 'They have'} no images.`)
        : sentence('This deletes ', ltr(String(cards)), ` card${cards === 1 ? '' : 's'} and `, ltr(String(images)), ` image${images === 1 ? '' : 's'}.`),
    scope: 'No card of another day or another account is deleted.',
    linked: (count: number): ReactNode =>
      sentence(
        ltr(String(count)), count === 1 ? ' card on another day is' : ' cards on other days are',
        ' linked to these — a trade recorded from a plan, or a result of a trade. ',
        count === 1 ? 'It stays, but loses that link' : 'They stay, but lose that link', ' once these are deleted for good.',
      ),
    changed: 'The day changed since this opened, so nothing was deleted. The numbers above are the day as it is now.',
    /** LIVE-1 — §110, APPROVED 2026-11-03: a #live of these trades filed on another day goes with its trade (rule 6). */
    moments: (count: number): ReactNode =>
      sentence(ltr(String(count)), count === 1 ? ' #live of these trades, filed on another day, is' : ' #live cards of these trades, filed on other days, are', ' deleted with them for good.'),
    window: (seconds: number): ReactNode =>
      sentence('You can undo it for ', ltr(String(seconds)), ' seconds; after that they are deleted for good, with their images.'),
    confirm: (count: number): string => `Delete ${String(count)} card${count === 1 ? '' : 's'}`,
    error: 'Could not delete the cards.',
  },
  /** Destroying a card already deleted (14g, D-224) — reachable only from a deleted card's row. */
  permanent: {
    open: 'Delete permanently…',
    title: (label: string): string => `Delete this ${label.toLowerCase()} permanently?`,
    images: (count: number): ReactNode =>
      count === 0
        ? 'This removes the card from the journal. It has no images.'
        : sentence('This removes the card and its ', ltr(String(count)), ` image${count === 1 ? '' : 's'} from the journal, including the image files on disk.`),
    linked: (count: number, hashtag: string, from: string): ReactNode =>
      sentence(
        ltr(String(count)), ' ', ltr(hashtag), count === 1 ? ' was' : ' were', ' recorded from this ', ltr(from), '. ',
        count === 1 ? 'Its' : 'Their', ' link to it will be lost, and cannot be put back.',
      ),
    /** The same loss for cards *drawn from* this one — a plan, from an analysis (0030) — in its own words (§56, question 6). */
    drawn: (count: number, hashtag: string, from: string): ReactNode =>
      sentence(
        ltr(String(count)), ' ', ltr(hashtag), count === 1 ? ' was' : ' were', ' drawn from this ', ltr(from), '. ',
        count === 1 ? 'Its' : 'Their', ' link to it will be lost, and cannot be put back.',
      ),
    linkedDeleted: (count: number, hashtag: string): ReactNode =>
      sentence(
        ltr(String(count)), ' deleted ', ltr(hashtag), count === 1 ? ' points' : ' point',
        ' at it as well, and would be restored without the link.',
      ),
    /**
     * **A trade's results, when the trade is destroyed** (23B-1d, D-334) — `FARSI_COPY_REVIEW.md` §31, approved
     * 2026-10-08 with the owner's change (no "settles" in the Farsi). They keep their money; only the link goes.
     */
    // Re-ruled 2026-10-08 (23B-2): the English follows the owner's final Farsi, sentence for sentence.
    settledBy: (count: number, _hashtag: string, from: string): ReactNode =>
      sentence(
        'This ', ltr(from), ' has ', ltr(String(count)), count === 1 ? ' result card. The card stays; only its' : ' result cards. The cards stay; only their',
        ' link to this trade is lost, and does not come back.',
      ),
    /** Its kind in words, as the approved Farsi says it («کارت نتیجه») — so both take only the count. */
    settledByDeleted: (count: number): ReactNode =>
      sentence(
        ltr(String(count)), count === 1 ? ' deleted result card also belongs' : ' deleted result cards also belong',
        ' to this trade; if restored, it comes back without this link.',
      ),
    balance: 'The balance does not change: it stopped counting this card when you deleted it.',
    /** FIELD-1C — §70, PROPOSED: its reminders go with it (rule 6). */
    reminders: (count: number): string => (count === 1 ? 'Its reminder is deleted too.' : `Its ${String(count)} reminders are deleted too.`),
    /** LIVE-1 — §110, APPROVED 2026-11-03: a trade's #live cards go with it (rule 6). */
    moments: (count: number): ReactNode => sentence('Its ', ltr(String(count)), ` #live card${count === 1 ? ' is' : 's are'} deleted too.`),
    /** The same dialog, speaking for a selection (day 17 §3). */
    manyTitle: (count: number): string => `Delete ${String(count)} cards permanently?`,
    manyImages: (cards: number, images: number): ReactNode =>
      images === 0
        ? sentence('This removes ', ltr(String(cards)), ' cards from the journal. They have no images.')
        : sentence('This removes ', ltr(String(cards)), ' cards and their ', ltr(String(images)), ` image${images === 1 ? '' : 's'} from the journal, including the image files on disk.`),
    manyLinked: (count: number): ReactNode =>
      sentence(ltr(String(count)), ` card${count === 1 ? '' : 's'} recorded from `, count === 1 ? 'one of these' : 'these', count === 1 ? ' loses' : ' lose', ' the link, and it cannot be put back.'),
    /** §31, APPROVED 2026-10-08 (23B-2): the same for a selection, where no one hashtag is true of every card. */
    manySettled: (count: number): ReactNode =>
      sentence(ltr(String(count)), count === 1 ? ' result card of these stays; only its link is lost' : ' result cards of these stay; only their link is lost', ', and cannot be put back.'),
    manyBackupsHold: (holding: number, kept: number, takenAt: ReactNode): ReactNode =>
      sentence('They leave the journal now. At least ', ltr(String(holding)), ' of the ', ltr(String(kept)), ' kept backups still hold them, with their images — the oldest from ', takenAt, ' — until newer backups replace them.'),
    manyBackupsNone: 'No kept backup holds them. Once they are removed, nothing can bring them back.',
    /** The oldest backup's moment, as the backup panel says it: "15 Sep at 08:00", one left-to-right run. */
    takenAt: (day: string, clock: string): ReactNode => ltr(`${day} at ${clock}`),
    backupsHold: (holding: number, kept: number, oldest: ReactNode): ReactNode =>
      sentence(
        'It leaves the journal now. ', ltr(String(holding)), ' of the ', ltr(String(kept)),
        ' kept backups still hold it, with its images — the oldest from ', oldest,
        ' — until newer backups replace them.',
      ),
    backupsNone: 'No kept backup holds it. Once it is removed, nothing can bring it back.',
    confirm: 'Delete permanently',
    error: 'Could not delete the card permanently.',
  },
}

export default en
