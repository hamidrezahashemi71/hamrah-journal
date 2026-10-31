import { useEffect, useRef, useState } from 'react'

import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { useToast } from '../../../../../design/index.ts'
import { useQuote } from '../../../../calculator/useQuote.ts'
import { writeToClipboard, type CopyOutcome } from '../../../../../app/clipboard.ts'
import { STRIP_WORDS } from './locale/index.ts'
import { orderTypeOf, stripLine, stripPieces, type StripPart } from './orderStrip.ts'
import styles from './OrderStrip.module.css'

/** How long each outcome stays: as the copy icons' (`CopyFigure`) — the owner asked for 1.5 s (WRAP-1 item 4a). */
const HOLD_MS: Record<CopyOutcome, number> = { copied: 1500, failed: 5000 }

type Pressed = { readonly which: StripPart | 'all'; readonly outcome: CopyOutcome }

/**
 * **The plan's order, as MetaTrader's dialog asks for it** (WRAP-1 item 4b): «Sell Limit · 3.68 · 4170.385 · SL … ·
 * TP …», each piece its own copy target, and «کپی همه» for the whole line. Under the position line of a plan that is
 * still to be placed — no broker ticket, no closure (`PlanView`); a plan MetaTrader already holds has nothing to type.
 *
 * - **The type follows the quote now** (`useQuote`, the calculator's own read: only while it is fresh, judged on the
 *   server against the account's login and the symbol's scale). No quote — markets shut, no terminal — and it is the
 *   plain side, never a guess. Nothing is stored.
 * - **A copy that is refused selects the text** and says so beside it, so Ctrl+C still gets it; silence would leave
 *   the clipboard holding the previous figure. A copy that went through is a toast (D-818).
 * - Left to right whatever the page's language: it is MetaTrader's order, read in MetaTrader's order.
 */
export function OrderStrip({ card, instruments }: { card: Card; instruments: readonly Instrument[] }) {
  const instrument = definitionFor(instruments, card.symbol)
  if (instrument === null || card.symbol === null || card.entry_price_scaled === null) return null
  return <Strip card={card} instrument={instrument} />
}

function Strip({ card, instrument }: { card: Card; instrument: Instrument }) {
  const words = useWords(STRIP_WORDS)
  const fresh = useQuote(card.account_id, card.symbol)
  const [pressed, setPressed] = useState<Pressed | null>(null)
  const say = useToast()
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(0)
  const pieces = useRef<HTMLSpanElement>(null)
  useEffect(() => () => { window.clearTimeout(timer.current) }, [])

  const type = orderTypeOf(card.direction, card.entry_price_scaled, fresh?.quote ?? null)

  /** Only the latest press may speak — `CopyFigure`'s rule, for the same reason. */
  async function copy(which: StripPart | 'all', text: string, shown: HTMLElement | null): Promise<void> {
    const call = ++latest.current
    window.clearTimeout(timer.current)
    const outcome = await writeToClipboard(text)
    if (call !== latest.current) return
    if (outcome === 'failed' && shown !== null) window.getSelection()?.selectAllChildren(shown)
    setPressed({ which, outcome })
    if (outcome === 'copied') say({ key: 'order-strip', tone: 'success', text: words.copied })
    timer.current = window.setTimeout(() => { setPressed(null) }, HOLD_MS[outcome])
  }

  return (
    <div className={styles.strip} dir="ltr" role="group" aria-label={words.legend} data-order-strip={type}>
      <span ref={pieces} className={styles.pieces}>
        {stripPieces(card, instrument, type).map((piece, index) => (
          <span key={piece.part} className={styles.slot}>
            {index > 0 && <span className={styles.dot} aria-hidden="true">·</span>}
            <button
              type="button"
              className={styles.piece}
              data-strip-piece={piece.part}
              data-state={pressed?.which === piece.part ? pressed.outcome : 'idle'}
              aria-label={words.copyPiece(piece.value)}
              onClick={(event) => { void copy(piece.part, piece.value, event.currentTarget) }}
            >
              {piece.prefix !== null && <span className={styles.prefix}>{piece.prefix} </span>}
              {piece.value}
            </button>
          </span>
        ))}
      </span>
      <button
        type="button"
        className={styles.all}
        data-strip-all
        data-state={pressed?.which === 'all' ? pressed.outcome : 'idle'}
        onClick={() => { void copy('all', stripLine(card, instrument, type), pieces.current) }}
      >
        {words.copyAll}
      </button>
      {pressed?.outcome === 'failed' && <span role="alert" className={styles.failed} dir="auto">{words.failed}</span>}
    </div>
  )
}
