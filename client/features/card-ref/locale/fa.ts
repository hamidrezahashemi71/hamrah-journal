import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §120, APPROVED by the owner, 2026-11-20 (Q2: the copied line names nothing more) (NOTE-1B, D-975) — «شناسه» for the id; the id itself Latin, isolated left to right (UX rule 5). */
const words: Words<typeof en> = {
  copy: (ref: string): ReactNode => sentence('کپی شناسه ', ltr(ref)),
  copied: (ref: string): ReactNode => sentence(ltr(`#${ref}`), ' کپی شد.'),
  failed: 'شناسه کپی نشد.',
}

export default words
