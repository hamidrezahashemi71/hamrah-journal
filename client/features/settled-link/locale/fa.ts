import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §121 B4 and §128 (UX-9 4d) — APPROVED by the owner, 2026-11-20 (§128 Q4 «پر شد: …»). Figures Latin (UX rule 5). */
const fa: Words<typeof en> = {
  line: (time: string): string => `از معاملهٔ ${time}`,
  go: 'رفتن به معامله',
  planTrade: (time: string): string => `پر شد: معاملهٔ ${time}`,
  tradePlan: (time: string): string => `از پلن ${time}`,
  goPlan: 'رفتن به پلن',
}

export default fa
