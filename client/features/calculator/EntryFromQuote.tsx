import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { SIDE_NAME, type QuoteSide } from './entryFromQuote.ts'
import { CALCULATOR_WORDS } from './locale/index.ts'
import styles from './ScratchCalculator.module.css'

const SIDES: readonly QuoteSide[] = ['BID', 'ASK']

/**
 * **Under the prices: where the entry came from, and the two presses that put the quote in it** (D-537).
 *
 * «از متاتریدر» stands only while the box still holds what the quote put there — one keystroke and it is his, and the
 * mark goes. The buttons exist only while there is a fresh quote to take: with none there is nothing here at all.
 */
export function EntryFromQuote({ marked, onPut }: { marked: boolean; onPut: ((side: QuoteSide) => void) | null }) {
  const words = useWords(CALCULATOR_WORDS)
  if (!marked && onPut === null) return null
  return (
    <p className={styles.entrySource}>
      {onPut !== null && SIDES.map((side) => (
        <Button key={side} variant="ghost" size="sm" aria-label={words.entryFrom(SIDE_NAME[side])} data-calculator-put={side} onClick={() => { onPut(side) }}>
          {SIDE_NAME[side]}
        </Button>
      ))}
      {marked && <span data-calculator="entry-source">{words.entryFromMetaTrader}</span>}
    </p>
  )
}
