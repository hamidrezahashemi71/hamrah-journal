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
 * - **It gives the entry and nothing else** (owner's ruling, 2026-10-13, D-540): no stop, no target and no size are
 *   worked out from it. An entry he types starts none of them either since PLAN-3 (D-835); the quote's never did, because a size
 *   computed from a stop he never chose is a risk figure he may trust by mistake. They wait for the stop he types.
 * - **While he has typed nothing** and changes the side, the entry is replaced by the other side of the quote.
 * - **What he typed is never replaced.** One keystroke in any box of the position and nothing here writes again for
 *   that symbol; emptying the entry does not ask for a refill. The two buttons are his own press, so they may.
 * - **No quote, no fill and no error** — no connector, a closed market, another account's terminal: the box stays empty.
 *
 * `mine` is recorded as it happens rather than inferred from the text (D-101's lesson): a box he emptied and a box
 * never touched hold the same text and are not the same thing.
 */
export function useEntryFromQuote({ symbol, direction, entryText, quote, setEntry }: {
  symbol: string | null
  direction: Direction
  entryText: string
  quote: PresentQuote | null
  /** Put a price in the entry box that is not his: it must start no stop, target or size (`RiskForm.placeEntry`). */
  setEntry: (text: string) => void
}): { fromMetaTrader: boolean; untouched: boolean; typed: () => void; put: (side: QuoteSide) => void } {
  const [filled, setFilled] = useState<Filled | null>(null)
  /** The symbol whose position he has typed in himself. A new symbol empties the boxes, and may be filled again. */
  const [mine, setMine] = useState<string | null>(null)

  const untouched = mine !== symbol
  const stillFilled = filled !== null && filled.symbol === symbol && filled.text === entryText
  const filledForThis = filled !== null && filled.symbol === symbol && filled.direction === direction
  const mayFill = symbol !== null && quote !== null && untouched
  /** An empty box — or, the side changed under an entry that is still the quote's: the other side of the quote. */
  const wanted = mayFill && !filledForThis && (entryText === '' || stillFilled) ? quoteText(fillingSide(direction), quote) : null

  useEffect(() => {
    if (wanted === null || symbol === null) return
    setEntry(wanted)
    setFilled({ text: wanted, symbol, direction })
    // `setEntry` is the risk form's and new each render: what decides is what is wanted, and for what.
  }, [wanted, symbol, direction])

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
