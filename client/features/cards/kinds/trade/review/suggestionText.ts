import type { ReactNode } from 'react'

import type { SuspectEvidence } from '../../../../../../shared/mistakes/suspects/index.ts'
import { formatRr } from '../../../risk/format.ts'
import type en from './locale/en.ts'

type SuggestWords = (typeof en)['suggest']

/**
 * **Why the journal suggests it, in one line** (SMB7-A, D-928) — the evidence its rule returned, never more: how far past
 * the plan's level the fill was, what the plan reached after a close by hand, or that the stop widened and how often. Figures Latin, two decimals as the plan form's
 * «1.40×ATR» and the outcome line's R.
 */
export function evidenceText(evidence: SuspectEvidence, words: SuggestWords): ReactNode {
  switch (evidence.rule) {
    case 'CHASE': return words.chase(formatRr(evidence.atr_multiple_hundredths), formatRr(evidence.k_hundredths))
    case 'EARLY_EXIT': return words.earlyExit[evidence.aim](formatRr(evidence.aim_r_hundredths))
    case 'STOP_WIDENED': return words.stopWidened(String(evidence.widened_steps))
  }
}
