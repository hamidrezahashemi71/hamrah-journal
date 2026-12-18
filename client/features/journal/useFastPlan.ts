import { useEffect, useEffectEvent, useState, type RefObject } from 'react'

import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { draftKey, draftSlot, FAST_SLOT, forgetDraft, type CardSeed, type FastWayIn } from '../cards/index.ts'
import { useFastPlanBirth } from '../day-pause/index.ts'
import { symbolToOpen } from './fastSeed.ts'

/**
 * **The way into «پلن سریع»** (FAST-PLAN-1, D-1213) — the page's half: the icon beside the kind and the key `F` are one press,
 * shut with its reason while the day is paused or over, and not ready until the balance a plan is sized on has loaded. The
 * kind is asked of the registry, as the calculator asks it (`kindFilledFrom`), never named.
 *
 * **A draft he closed is thrown away** — `Esc` and × asked him first (D-574); a reload is not a close, and its draft comes
 * back. Thrown away one commit after the form has gone: the form writes its draft once more as it unmounts (FIELD-1A).
 */
export function useFastPlan({ accountId, day, ready, cards, instruments, composing, open, picker, unfold }: {
  readonly accountId: string
  /** The day the plan is filed under — its tab — or null with none open: no way in. */
  readonly day: string | null
  readonly ready: boolean
  readonly cards: readonly Card[]
  readonly instruments: readonly Instrument[]
  readonly composing: { readonly mode: string } | null
  readonly open: (kind: CardKindId, seed: CardSeed) => void
  /** The picker the icon stands in: a shut press goes to it, and its tooltip says why. */
  readonly picker: RefObject<HTMLDivElement | null>
  /** The plan just made is opened, so its send button is on the page. */
  readonly unfold: (cardId: string) => void
}): { readonly wayIn: FastWayIn; readonly onClosed: () => void; readonly onSaved: (cardId: string) => void } {
  const shut = useFastPlanBirth(accountId)
  const planned = kindFilledFrom('ORDER', 'opening')
  const fast = composing?.mode === 'fast'
  const [closed, setClosed] = useState(0)
  const forget = useEffectEvent(() => {
    if (day !== null && planned !== null) forgetDraft(draftKey(accountId, day, draftSlot(undefined, planned.id, FAST_SLOT)))
  })
  useEffect(() => { if (closed > 0) forget() }, [closed])

  const onClosed = (): void => { if (fast) setClosed((n) => n + 1) }
  return {
    wayIn: {
      shut,
      ready: ready && day !== null && planned !== null,
      onPress: () => {
        if (shut !== null) picker.current?.querySelector<HTMLElement>('[data-fast-plan-open]')?.focus()
        else if (ready && day !== null && planned !== null) open(planned.id, seedOf(symbolToOpen(cards, instruments)))
      },
    },
    onClosed,
    onSaved: (cardId) => {
      if (fast) unfold(cardId)
      onClosed()
    },
  }
}

const seedOf = (symbol: string | null): CardSeed => (symbol === null ? {} : { symbol })
