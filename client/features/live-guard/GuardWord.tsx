import { useWords } from '../../app/locale/useWords.ts'
import { useDayGuard } from './dayGuard.tsx'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { wordOf } from './now/guardNow.ts'

/**
 * **The guard in two words, for a box that stands apart from it** (GUARD-BOX-1 C5; D-1143) — «آخرین خواندن از متاتریدر»
 * while the guard is starting, waiting for the broker's clock, idle or on another account: the faint line's own words
 * (§160 rows 18–23), from the day's one guard read. Nothing when the guard says nothing.
 */
export function GuardWord({ accountId }: { accountId: string }) {
  const words = useWords(LIVE_GUARD_WORDS)
  const word = wordOf(useDayGuard()?.alerts.data?.guard ?? null, accountId)
  if (word === null) return null
  return <span data-mt-read-word={word.key}>{word.key === 'watching' ? `${words.now.faint.watching} ${word.at}` : words.now.faint[word.key]}</span>
}
