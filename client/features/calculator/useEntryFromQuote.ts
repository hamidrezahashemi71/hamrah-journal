import { useEffect, useState } from 'react'

import type { PresentQuote } from '../../../shared/quote.ts'
import type { Direction } from '../cards/risk/types.ts'
import { fillingSide, quoteText, type QuoteSide } from './entryFromQuote.ts'

/** The entry MetaTrader's quote put in the box: which text, for which symbol and side. */
interface Filled {
  readonly text: string
  readonly symbol: string
  readonly direction: Direction
}

/**
 * **The entry box, filled from MetaTrader's quote until he types** (owner's instruction, 2026-10-13, D-537).
 *
 * - **Filled once, into an empty box**: Ask for a buy, Bid for a sell. Not again on the next read — a price that moved
 *   under his stop and his size every five seconds would be the form fighting him.
 * - **It goes in as an entry he typed would**, through the form's own edit — so the stop, the target and the size are
 *   the form's usual starting values (`seedFromEntry`), on the right side of the entry, and his to replace.
 * - **While he has typed nothing** and changes the side, the prices are emptied and filled again from the other side
 *   of the quote, so the starting stop is not left on the wrong side of a sell.
 * - **What he typed is never replaced.** One keystroke in any box of the position and nothing here writes again for
 *   that symbol; emptying the entry does not ask for a refill. The two buttons are his own press, so they may.
 * - **No quote, no fill and no error** — no connector, a closed market, another account's terminal: the box stays empty.
 *
 * `mine` is recorded as it happens rather than inferred from the text (D-101's lesson): a box he emptied and a box
 * never touched hold the same text and are not the same thing.
 */
export function useEntryFromQuote({ symbol, direction, entryText, quote, setEntry, emptyPrices }: {
  symbol: string | null
  direction: Direction
  entryText: string
  quote: PresentQuote | null
  setEntry: (text: string) => void
  /** Empty the three prices and the size, keeping the side and the risk he asked for. */
  emptyPrices: () => void
}): { fromMetaTrader: boolean; untouched: boolean; typed: () => void; put: (side: QuoteSide) => void } {
  const [filled, setFilled] = useState<Filled | null>(null)
  /** The symbol whose position he has typed in himself. A new symbol empties the boxes, and may be filled again. */
  const [mine, setMine] = useState<string | null>(null)

  const untouched = mine !== symbol
  const stillFilled = filled !== null && filled.symbol === symbol && filled.text === entryText
  const filledForThis = filled !== null && filled.symbol === symbol && filled.direction === direction
  const mayFill = symbol !== null && quote !== null && untouched
  /** The side changed under an entry that is still the quote's: start the prices again, for the next render to fill. */
  const restart = mayFill && stillFilled && !filledForThis
  const wanted = mayFill && entryText === '' && !filledForThis ? quoteText(fillingSide(direction), quote) : null

  useEffect(() => {
    if (restart) emptyPrices()
    if (wanted === null || symbol === null) return
    setEntry(wanted)
    setFilled({ text: wanted, symbol, direction })
    // `setEntry` and `emptyPrices` are the risk form's and new each render: what decides is what is wanted, and for what.
  }, [restart, wanted, symbol, direction])

  return {
    fromMetaTrader: stillFilled,
    untouched,
    typed: () => { setMine(symbol) },
    put: (side) => {
      if (symbol === null || quote === null) return
      const text = quoteText(side, quote)
      setEntry(text)
      setFilled({ text, symbol, direction })
    },
  }
}
