import { useState } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { IconButton, useToast, type KindChip } from '../../design/index.ts'
import { ATTACH_WORDS } from '../attach/index.ts'
import { clockTime } from '../cards/index.ts'
import { DayFull, setDayTack } from './api.ts'
import { DAY_TACK_WORDS } from './locale/index.ts'
import { isTacked, pressStill, type Pressed } from './tacks.ts'

/** A kind as a list draws it — the caller's own registry lookup (the import ratchet: the kinds have no door). */
export type ChipOf = (kind: CardKindId) => KindChip

/**
 * **«سنجاق»** (DAY-PIN-1, D-1118) — beside ★ on every card's header and on the day's top row alike: one press tacks the card to
 * the top of its day or lets it go. Not a card edit (★'s rule), shown the moment it is pressed and then written; a write that
 * fails puts it back and says so. A third is refused naming the two, in the attach list's own form («10:42 · پلن · P-NKA0D»).
 */
export function TackToggle({ card, chipOf }: { card: Pick<Card, 'id' | 'day_tack'>; chipOf: ChipOf }) {
  const words = useWords(DAY_TACK_WORDS)
  const { option } = useWords(ATTACH_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const [pressed, setPressed] = useState<Pressed | null>(null)
  const still = pressStill(pressed, card.day_tack)
  if (still !== pressed) setPressed(still) // the re-read moved the card: this press has had its say
  const tacked = isTacked(card.day_tack, still)

  async function toggle(): Promise<void> {
    setPressed({ from: card.day_tack, to: !tacked })
    try {
      await setDayTack(card.id, !tacked)
    } catch (cause: unknown) {
      setPressed(null)
      const names = cause instanceof DayFull ? cause.held.map((one) => option(clockTime(one.occurred_at), chipOf(one.kind).name, one.ref)) : []
      say({ key: 'card-tack', tone: 'error', text: names.length > 0 ? words.full(names[0], names[1]) : errorText(cause, words.saveError) })
    }
  }

  return (
    <IconButton
      icon="tack"
      size="mark" // the ★'s own box: a header that carries one is no taller (UX rule 9)
      label={tacked ? words.untack : words.tack}
      aria-pressed={tacked}
      data-day-tack={tacked ? 'on' : 'off'}
      onClick={() => { void toggle() }}
    />
  )
}
