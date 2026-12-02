import { useWords } from '../../app/locale/useWords.ts'
import { DAY_PAUSE_WORDS } from './locale/index.ts'
import { stateLine } from './pauseText.ts'
import { usePauseNow } from './usePause.ts'

/**
 * **The pause in words, for «وضعیت روز» folded** (PAUSE-1 §2.5; law 2 — a state that changes what he may do stays in
 * sight): «مکث تا 14:30 بروکر» / «مکث» while one is in force, null otherwise — the strip's own state line, not a second one.
 */
export function usePauseLine(accountId: string | null): string | null {
  const words = useWords(DAY_PAUSE_WORDS)
  const now = usePauseNow(accountId)
  return now === null || now.day === null || now.pause === null ? null : stateLine(now.pause, now.day.edge.clock, words)
}
