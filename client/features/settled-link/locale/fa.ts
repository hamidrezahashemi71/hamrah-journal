import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §121 B4 — PROPOSED. Figures Latin (UX rule 5). */
const fa: Words<typeof en> = {
  line: (time: string): string => `از معاملهٔ ${time}`,
  go: 'رفتن به معامله',
}

export default fa
