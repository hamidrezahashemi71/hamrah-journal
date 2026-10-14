import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { PRICE_ALERT_WORDS } from './locale/index.ts'
import { PriceAlertDialog } from './PriceAlertDialog.tsx'

/**
 * **«هشدار قیمت» on a card that offers it** (5L-D part B) — which kinds is the registry's (`offersPriceAlert`), so the
 * list that places this names none. Opens on the card's own symbol and links the alert to the card. The day view's
 * list shows it from then on.
 */
export function PriceAlertButton({ card, instruments, onSet }: { card: Card; instruments: readonly Instrument[]; onSet?: () => void }) {
  const words = useWords(PRICE_ALERT_WORDS)
  const [open, setOpen] = useState(false)
  if (instruments.length === 0) return null

  return (
    <>
      {/* A bell, named and titled in words: a plan's header already holds its record and withdraw actions, and a word more
          would push Edit and Delete out of their one corner (D-362). */}
      <Button size="sm" variant="ghost" aria-label={words.open} title={words.open} data-card-price-alert onClick={() => { setOpen(true) }}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      </Button>
      {open && (
        <PriceAlertDialog accountId={card.account_id} instruments={instruments} symbol={card.symbol} cardId={card.id}
          onClose={() => { setOpen(false) }} onSet={() => { setOpen(false); onSet?.() }} />
      )}
    </>
  )
}
