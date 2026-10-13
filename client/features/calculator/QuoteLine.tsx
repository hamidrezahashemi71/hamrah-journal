import { formatScaled } from '../../../shared/price.ts'
import { entryAgainstQuote, type PresentQuote } from '../../../shared/quote.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Direction } from '../cards/risk/types.ts'
import { SIDE_NAME } from './entryFromQuote.ts'
import { CALCULATOR_WORDS } from './locale/index.ts'
import styles from './ScratchCalculator.module.css'

/**
 * **MetaTrader's Bid and Ask, and how far his entry is from the side that fills it** (PLAN-1 item 5).
 *
 * One quiet line under the prices: he read the level off TradingView, and this is what the terminal he will trade it
 * in quotes right now — on FeneFX's three-decimal gold the two differ by a visible margin. A buy is compared with the
 * Ask and a sell with the Bid; the difference is a distance between two prices, at the symbol's own decimals.
 *
 * **Shown only while the quote is fresh, and gone otherwise** — no connector, a closed market, another account's
 * terminal, a symbol at another scale: each is simply no line (`shared/quote.ts`). Never a greyed price, and never a
 * figure of the journal. The line itself puts nothing in the plan; the entry box may start from the same quote
 * (`useEntryFromQuote`, D-537), and then it is a number in a box he sees, like any he typed.
 */
export function QuoteLine({ fresh, direction, entryScaled }: {
  /** The calculator's one read of the quote (`useQuote`), which also fills the entry — null is no line. */
  fresh: { quote: PresentQuote; ageSeconds: number } | null
  direction: Direction
  entryScaled: number | null
}) {
  const words = useWords(CALCULATOR_WORDS)
  if (fresh === null) return null

  const { quote, ageSeconds } = fresh
  const price = (scaled: number): string => formatScaled(scaled, quote.price_scale)
  const against = entryScaled === null ? null : entryAgainstQuote(direction, entryScaled, quote)
  return (
    <p className={styles.status} data-calculator="quote" data-quote-age={ageSeconds}>
      {words.quote(price(quote.bid_scaled), price(quote.ask_scaled), String(ageSeconds))}
      {against !== null && (
        <>
          {' '}
          <span data-quote-difference={against.difference_scaled}>
            {against.difference_scaled === 0
              ? words.quoteEqual(SIDE_NAME[against.side])
              : against.difference_scaled > 0
                ? words.quoteAbove(price(against.difference_scaled), SIDE_NAME[against.side])
                : words.quoteBelow(price(-against.difference_scaled), SIDE_NAME[against.side])}
          </span>
        </>
      )}
    </p>
  )
}
