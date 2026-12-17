import { createContext, use, type ReactNode } from 'react'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { routeToHash } from '../../../app/routes.ts'
import { Button } from '../../../design/index.ts'
import { CHECKLIST_WORDS } from './locale/index.ts'
import styles from './Checklist.module.css'

/**
 * **One root cause, one line, one button** (TERM-1 item 4, owner 2026-10-30 14:59, D-833).
 *
 * An account with no instrument registered has no symbol for the broker's clock to be sampled from, so the day view
 * said four things that are one: «تقویم خبر در دسترس نیست», «ساعت بروکر هنوز سنجیده نشده», the sync panel's "no symbol
 * was read", «این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده» — and the price-alert and review hints. Wherever the cause
 * holds, each of those places says «نماد این حساب هنوز ثبت نشده» instead, with one button to the checklist's
 * instrument row (which, after items 1–2, usually confirms itself). In the day view it is said once, on the strip.
 *
 * The cause is known only once the account's instruments have loaded and are none: while they load, or when their read
 * failed, nothing is claimed and each place says what it always said.
 */
const Cause = createContext<{ readonly accountId: string } | null>(null)

export function NoInstrumentScope({ accountId, instruments, children }: { readonly accountId: string; readonly instruments: readonly Instrument[] | null; readonly children: ReactNode }) {
  return <Cause value={instruments !== null && instruments.length === 0 ? { accountId } : null}>{children}</Cause>
}

/** True when the reason for what this place would say is that the account has no instrument. */
export function useNoInstrument(): boolean {
  return use(Cause) !== null
}

/** `place` names where it stands — `strip`, `sync`, `price-alerts`, `review`, `card-form`, `panel` (PIN-1), `settings` (RISK-FRAME-1) — for the specs, not for him. */
export function NoInstrumentLine({ place }: { readonly place: 'strip' | 'sync' | 'price-alerts' | 'review' | 'card-form' | 'panel' | 'settings' }) {
  const words = useWords(CHECKLIST_WORDS)
  const cause = use(Cause)
  if (cause === null) return null
  const open = (): void => {
    window.location.hash = routeToHash({ name: 'terminal', accountId: cause.accountId, row: 'instruments' })
  }
  return (
    <p className={styles.cause} role="status" data-root-cause="no-instrument" data-root-cause-place={place}>
      {words.rootCause.line} <Button variant="secondary" size="sm" onClick={open}>{words.rootCause.open}</Button>
    </p>
  )
}
