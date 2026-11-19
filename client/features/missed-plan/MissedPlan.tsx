import { useEffect, useRef, useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { clockTime } from '../cards/time.ts'
import styles from '../plan-closure/PlanClosure.module.css'
import { markMissed, readVerdict, unmarkMissed } from './api.ts'
import { MISSED_PLAN_WORDS } from './locale/index.ts'

/** A press that writes, says its refusal in a toast (D-818), and re-reads the day — the shape `ClosureControl`'s presses have. */
function usePress(cardId: string, onChanged: () => void) {
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const press = async (write: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await write()
      onChanged()
    } catch (cause) {
      say({ key: `plan-missed-${cardId}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  return { busy, press }
}

/**
 * **«از دست رفت»'s write** — the mark, then the verdict asked of MetaTrader's bars. The verdict is a reading, not part of
 * the mark: one that fails leaves the plan missed and unread, asked again when the plan is next shown. One function for
 * the closure control's menu item (UX-11A1 item 8: only its place moved) and the button below.
 */
export async function markMissedAndRead(cardId: string): Promise<void> {
  await markMissed(cardId)
  await readVerdict(cardId).catch(() => null)
}

/**
 * **«از دست رفت»** (GREEN-3 B, D-685) — a setup he saw and did not take. One click, no confirmation: it is undone from
 * the plan's own line. Since UX-11A1 it is an item of the closure control's ▾ (`ClosureControl`); this button stands
 * alone only on a plan holding a MetaTrader ticket, which the broker's own state closes and so offers no «کنار گذاشتم».
 */
export function MissedButton({ cardId, onChanged }: { cardId: string; onChanged: () => void }) {
  const words = useWords(MISSED_PLAN_WORDS)
  const { busy, press } = usePress(cardId, onChanged)
  return <Button size="sm" variant="ghost" disabled={busy} data-missed-mark onClick={() => { void press(() => markMissedAndRead(cardId)) }}>{words.mark}</Button>
}

/**
 * **A missed plan, on the plan itself**: when he marked it, what it would have done — «نامعلوم» when one bar held both,
 * «هنوز خوانده نشده» while there is no reading, never a guess — and «برگرداندن», his undo. An unread plan asks for its
 * verdict once each time it is shown (scope-warden: no timer), and re-reads the day when one was kept.
 */
export function MissedLine({ card, onChanged }: { card: Card; onChanged: () => void }) {
  const words = useWords(MISSED_PLAN_WORDS)
  const { busy, press } = usePress(card.id, onChanged)
  const asked = useRef<string | null>(null)

  useEffect(() => {
    if (card.missed_at === null || card.hypo_outcome !== null || asked.current === card.id) return
    asked.current = card.id
    void readVerdict(card.id).then((verdict) => { if (verdict.state === 'read') onChanged() }, () => null)
  }, [card.id, card.missed_at, card.hypo_outcome, onChanged])

  if (card.missed_at === null) return null
  return (
    <p className={styles.line} data-plan-missed={card.hypo_outcome ?? 'UNREAD'}>
      {/* Stored in UTC: shown at his own clock, as every time on a card is. */}
      <span>{words.missed(clockTime(nowIsoWithOffset(new Date(card.missed_at))))}</span>
      <span>{card.hypo_outcome === null ? words.unread : words.verdict[card.hypo_outcome]}</span>
      <Button variant="ghost" size="sm" disabled={busy} data-missed-undo onClick={() => { void press(() => unmarkMissed(card.id)) }}>{words.undo}</Button>
    </p>
  )
}
