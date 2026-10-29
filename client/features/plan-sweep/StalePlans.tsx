import { useEffect, useState } from 'react'

import { formatScaled } from '../../../shared/price.ts'
import type { StalePlan, SweepChoice } from '../../../shared/schemas/plan-sweep.ts'
import { SWEEP_CHOICES } from '../../../shared/schemas/plan-sweep.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, ChipGroup, Dialog, useToast } from '../../design/index.ts'
import { useDayRules } from '../day-rules/dayRules.ts'
import { answerStalePlans, readStalePlans, type StalePlans as Stale } from './api.ts'
import { PLAN_SWEEP_WORDS } from './locale/index.ts'
import styles from './StalePlans.module.css'
import { sweepAskPinnedOff } from './sweepPin.ts'

/** A per-tab convenience, never a record: «بعداً» today, for this account (the plans themselves stay open and listed). */
const laterKey = (accountId: string, today: string): string => `hamrah.sweep.later.${accountId}.${today}`
function readLater(key: string): boolean {
  try { return window.sessionStorage.getItem(key) === '1' } catch { return false }
}
function writeLater(key: string): void {
  try { window.sessionStorage.setItem(key, '1') } catch { /* a blocked store only means the dialog asks again */ }
}

/**
 * **«پلن‌های باز دیروز»** (PLAN-SWEEP item 1) — at the day's first open on a new broker day, every plan still open from
 * an earlier day, each with «کنار گذاشتن» · «از دست رفت» · «نگه دار». Saved only with a choice for every plan; Esc or
 * «بعداً» puts it off, and the header chip «2 پلن دیروز» opens it again. In ASK mode only — an AUTO mode has decided
 * them on the server before this reads (`plan-sweep/pass.ts`). Read again when the broker day turns. A save that fails
 * keeps the dialog open with his choices, and says why in a toast (D-818).
 */
export function StalePlans({ accountId, onDecided }: { accountId: string; onDecided: () => void }) {
  const words = useWords(PLAN_SWEEP_WORDS)
  const brokerDay = useDayRules(accountId)?.day ?? null
  const [stale, setStale] = useState<Stale | null>(null)
  const [open, setOpen] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    readStalePlans(accountId, abort.signal).then((read) => {
      setStale(read)
      setOpen(read.mode === 'ASK' && read.today !== null && read.plans.length > 0 && !readLater(laterKey(accountId, read.today)) && !sweepAskPinnedOff(() => window.localStorage))
    }, () => { setStale(null) })
    return () => { abort.abort() }
  }, [accountId, brokerDay, version])

  if (stale === null || stale.mode !== 'ASK' || stale.plans.length === 0 || stale.today === null) return null
  const today = stale.today
  return (
    <>
      {!open && (
        <button type="button" className={styles.chip} data-stale-plans-chip onClick={() => { setOpen(true) }}>{words.chip(stale.plans.length)}</button>
      )}
      {open && (
        <StaleDialog
          accountId={accountId} plans={stale.plans}
          onLater={() => { writeLater(laterKey(accountId, today)); setOpen(false) }}
          onSaved={() => { setOpen(false); setVersion((count) => count + 1); onDecided() }}
        />
      )}
    </>
  )
}

function StaleDialog({ accountId, plans, onLater, onSaved }: { accountId: string; plans: readonly StalePlan[]; onLater: () => void; onSaved: () => void }) {
  const words = useWords(PLAN_SWEEP_WORDS)
  const [choices, setChoices] = useState<Readonly<Record<string, SweepChoice>>>({})
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const complete = plans.every((plan) => choices[plan.card_id] !== undefined)

  const save = async (): Promise<void> => {
    if (!complete) return
    setBusy(true)
    try {
      await answerStalePlans(accountId, plans.map((plan) => ({ card_id: plan.card_id, choice: choices[plan.card_id] ?? 'KEPT' })))
      onSaved()
    } catch (cause) {
      // A failed save keeps his choices on screen (UX rule 4), and says why.
      say({ key: 'stale-plans', tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  const price = (plan: StalePlan, scaled: number | null): string => (scaled === null || plan.price_scale === null ? words.unknown : formatScaled(scaled, plan.price_scale))
  return (
    <Dialog
      open title={words.title} onClose={onLater} dirty={() => Object.keys(choices).length > 0}
      footer={
        <>
          <Button variant="secondary" onClick={onLater} data-stale-later>{words.later}</Button>
          <Button variant="primary" disabled={!complete || busy} data-stale-save onClick={() => { void save() }}>{words.save}</Button>
        </>
      }
    >
      <p className={styles.intro}>{words.intro}</p>
      <ul className={styles.plans}>
        {plans.map((plan) => (
          <li key={plan.card_id} className={styles.plan} data-stale-plan={plan.card_id}>
            <p className={styles.levels}>
              <strong dir="ltr">{plan.symbol ?? words.unknown}</strong>
              {' '}{plan.direction === null ? '' : words.side[plan.direction]}
              {' · '}<span dir="ltr">{words.levels(price(plan, plan.entry_price_scaled), price(plan, plan.stop_price_scaled), price(plan, plan.target_price_scaled))}</span>
              {' · '}{words.day(plan.plan_day)}
            </p>
            <ChipGroup name={`stale-${plan.card_id}`} label={words.choiceLabel} value={choices[plan.card_id] ?? null}
              onChange={(choice) => { setChoices((all) => (choice === null ? Object.fromEntries(Object.entries(all).filter(([id]) => id !== plan.card_id)) : { ...all, [plan.card_id]: choice })) }}
              chips={SWEEP_CHOICES.map((value) => ({ value, label: words.choices[value] }))} />
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
