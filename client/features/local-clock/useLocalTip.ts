import { useWords } from '../../app/locale/useWords.ts'
import { LOCAL_CLOCK_WORDS } from './locale/index.ts'
import { browserZoneName, useLocalClock } from './localClock.ts'

/**
 * A broker stamp's tooltip — the same instant on his clock, «16:00 تهران» — or undefined while he has turned his clock
 * off (WRAP-3-LIVE item 2, D-763). `clock` is the caller's `HH:MM` of an instant the server placed (D-348), never guessed.
 */
export function useLocalTip(clock: string | null): string | undefined {
  const words = useWords(LOCAL_CLOCK_WORDS)
  const [choice] = useLocalClock()
  return choice === 'hidden' || clock === null ? undefined : words.tip(clock, words.zone[browserZoneName()])
}
