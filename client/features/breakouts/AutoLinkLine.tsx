import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { updateCard } from '../cards/api.ts'
import { useDayCards } from '../cards/dayCards.ts'
import { clockTime } from '../cards/time.ts'
import { useBreakout } from './breakouts.ts'
import { BREAKOUT_WORDS } from './locale/index.ts'
import styles from './Breakouts.module.css'

/**
 * **«پیوند خودکار به #analysis …» and its one-press undo** (BRK-1, the brief's item 3, D-870) — on a #plan while its link
 * is still the one the journal made when he saved it. «برداشتن» unlinks the card (a normal edit, in its history); the
 * snapshot keeps its record of what the journal did. No dialog (the brief): the press says what it did (S4).
 *
 * Once he has drawn the plan under that analysis himself (LIVE-1 AMENDMENT A: his drop sets the link, «دستی»), the link
 * is his, and the line no longer says the journal made it.
 *
 * **Quiet** (UX-11 item 12, D-1081): the line in the faint ink, «برداشتن» a ghost press in the line's own type (`line`) —
 * so neither competes with the plan's own figures. The same button, the same name, the same press.
 */
export function AutoLinkLine({ card }: { card: Pick<Card, 'id' | 'analysis_card_id' | 'attached_to_card_id'> }) {
  const words = useWords(BREAKOUT_WORDS)
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const auto = useBreakout(card.id)?.auto_analysis_card_id ?? null
  const analysis = useDayCards().find((one) => one.id === auto)
  if (auto === null || card.analysis_card_id !== auto || card.attached_to_card_id === auto || analysis === undefined) return null

  const unlink = async (): Promise<void> => {
    setBusy(true)
    try {
      await updateCard(card.id, { analysis_card_id: null })
      say({ key: `auto-link-${card.id}`, tone: 'success', text: words.link.done })
    } catch {
      say({ key: `auto-link-${card.id}`, tone: 'error', text: words.link.failed })
    } finally {
      setBusy(false)
    }
  }
  return (
    <p className={styles.link} data-auto-link>
      <span dir="auto">{words.link.line(clockTime(analysis.occurred_at))}</span>
      <Button size="line" variant="ghost" disabled={busy} onClick={() => { void unlink() }} data-auto-link-undo>{words.link.undo}</Button>
    </p>
  )
}
