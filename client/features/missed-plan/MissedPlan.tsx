import { useEffect, useRef, useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { clockTime } from '../cards/time.ts'
import styles from '../plan-closure/PlanClosure.module.css'
import { markMissed, readVerdict, unmarkMissed } from './api.ts'
import { MISSED_PLAN_WORDS } from './locale/index.ts'

/** A press that writes, says its refusal, and re-reads the day — the shape `WithdrawButton` has. */
function usePress(onChanged: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const press = async (write: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await write()
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, press }
}

/**
 * **«از دست رفت»** (GREEN-3 B, D-685) — on an open plan, beside «ثبت معامله» and «کنار گذاشتم»: a setup he saw and did
 * not take. One click, no confirmation: it is undone from the plan's own line. Right after it, the verdict is asked of
 * MetaTrader's bars; a reading that cannot be made yet is asked again when the plan is next shown.
 */
export function MissedButton({ cardId, onChanged }: { cardId: string; onChanged: () => void }) {
  const words = useWords(MISSED_PLAN_WORDS)
  const { busy, error, press } = usePress(onChanged)
  const mark = async (): Promise<void> => {
    await markMissed(cardId)
    // The verdict is a reading, not part of the mark: one that fails leaves the plan missed and unread.
    await readVerdict(cardId).catch(() => null)
  }
  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} data-missed-mark onClick={() => { void press(mark) }}>{words.mark}</Button>
      {error !== null && <span className={styles.error} role="alert">{error}</span>}
    </>
  )
}

/**
 * **A missed plan, on the plan itself**: when he marked it, what it would have done — «نامعلوم» when one bar held both,
 * «هنوز خوانده نشده» while there is no reading, never a guess — and «برگرداندن», his undo. An unread plan asks for its
 * verdict once each time it is shown (scope-warden: no timer), and re-reads the day when one was kept.
 */
export function MissedLine({ card, onChanged }: { card: Card; onChanged: () => void }) {
  const words = useWords(MISSED_PLAN_WORDS)
  const { busy, error, press } = usePress(onChanged)
  const asked = useRef<string | null>(null)

  useEffect(() => {
    if (card.missed_at === null || card.hypo_outcome !== null || asked.current === card.id) return
    asked.current = card.id
    void readVerdict(card.id).then((verdict) => { if (verdict.state === 'read') onChanged() }, () => null)
  }, [card.id, card.missed_at, card.hypo_outcome, onChanged])

  if (card.missed_at === null) return null
  return (
    <>
      <p className={styles.line} data-plan-missed={card.hypo_outcome ?? 'UNREAD'}>
        {/* Stored in UTC: shown at his own clock, as every time on a card is. */}
        <span>{words.missed(clockTime(nowIsoWithOffset(new Date(card.missed_at))))}</span>
        <span>{card.hypo_outcome === null ? words.unread : words.verdict[card.hypo_outcome]}</span>
        <Button variant="ghost" size="sm" disabled={busy} data-missed-undo onClick={() => { void press(() => unmarkMissed(card.id)) }}>{words.undo}</Button>
      </p>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </>
  )
}
