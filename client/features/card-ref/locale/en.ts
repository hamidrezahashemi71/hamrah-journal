import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * A card's reference id in its «…» (NOTE-1B, D-975) — `FARSI_COPY_REVIEW.md` §120, **PROPOSED**. One press copies
 * `#N-7K3QM`, ready to paste into «گفت‌وگو». The id is Latin, isolated left to right inside the sentence (UX rule 5).
 */
const words = {
  /** The menu item: the id, and what one press does. */
  copy: (ref: string): ReactNode => sentence('Copy id ', ltr(ref)),
  copied: (ref: string): ReactNode => sentence(ltr(`#${ref}`), ' copied — paste it into «Conversation».'),
  failed: 'The id was not copied.',
}

export default words
