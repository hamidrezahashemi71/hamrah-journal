import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/** The way back from a delete (14e, D-218) — the strip after a delete, and a day's deleted cards. */
const en = {
  strip: {
    deleted: (hashtag: string, time: string): ReactNode => sentence('Deleted ', ltr(hashtag), ' at ', ltr(time), '.'),
    restore: 'Restore',
    restoring: 'Restoring…',
    dismiss: 'Dismiss',
    error: 'Could not restore the card.',
  },
  day: {
    count: (count: number): ReactNode => sentence(ltr(String(count)), ` deleted card${count === 1 ? '' : 's'}`),
    list: 'Deleted cards on this day',
    marker: 'Deleted',
    restore: 'Restore',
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
    linkedDeleted: (count: number, hashtag: string): ReactNode =>
      sentence(
        ltr(String(count)), ' deleted ', ltr(hashtag), count === 1 ? ' points' : ' point',
        ' at it as well, and would be restored without the link.',
      ),
    balance: 'The balance does not change: it stopped counting this card when you deleted it.',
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
