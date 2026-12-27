import { useWords } from '../../../../../app/locale/useWords.ts'
import type { CardSeed } from '../../types.ts'
import { OUTSIDE_WORDS } from './locale/index.ts'
import { expiryMoved } from './outsideForm.ts'

/** **The one refusal a pasted plan's save has of its own** (SCAN-2, D-1267): its expiry was the broker's yesterday. Judged at the save; nothing without a block or an expiry in it. */
export function useExpiryMoved(seed: CardSeed | undefined): (expiryText: string) => Record<string, string> {
  const words = useWords(OUTSIDE_WORDS)
  return (expiryText) => (expiryMoved(seed, expiryText, Date.now()) ? { plan_expiry_broker_minute: words.expiryMoved } : {})
}
