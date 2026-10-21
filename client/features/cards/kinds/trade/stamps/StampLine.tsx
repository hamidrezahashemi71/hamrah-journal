import { useWords } from '../../../../../app/locale/useWords.ts'
import { DAY_MOOD_WORDS } from '../../../../day-mood/locale/index.ts'
import { STAMP_WORDS } from './locale/index.ts'
import { STAMP_SEPARATOR, stampParts } from './stampText.ts'
import { useTradeStamps } from './tradeStamps.ts'
import styles from './StampLine.module.css'

/**
 * **What stood behind the trade when he took it** — one muted line under the position line (GREEN-1, D-653):
 * «لندن · معاملهٔ 2 · پلن 11 دقیقه قبل از ورود · 45 دقیقه بعد از آخرین ضرر · حال: حریص/FOMO». Nothing while the day
 * is unread, and nothing for a trade with no part to show.
 */
export function StampLine({ cardId }: { cardId: string }) {
  const words = useWords(STAMP_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  const stamps = useTradeStamps(cardId)
  const parts = stamps === null ? [] : stampParts(stamps, words, moods)
  if (parts.length === 0) return null
  return (
    <p className={styles.line} data-trade-stamps>
      {parts.join(STAMP_SEPARATOR)}
    </p>
  )
}
