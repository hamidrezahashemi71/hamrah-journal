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
}

export default en
