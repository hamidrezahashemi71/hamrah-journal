import { useEffect, useState } from 'react'

import { formatScaled } from '../../../shared/price.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { PriceAlert } from '../../../shared/schemas/price-alert.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog, IconButton } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { clockTime } from '../cards/time.ts'
import { REFRESH_MS } from '../live-guard/useAlerts.ts'
import { deletePriceAlert, expirePriceAlert, readPriceAlerts, rearmPriceAlert, type SetOutcome } from './api.ts'
import { PRICE_ALERT_WORDS } from './locale/index.ts'
import { PriceAlertDialog } from './PriceAlertDialog.tsx'
import styles from './PriceAlerts.module.css'

/** Which way the price must come, as a mark: the same in every language, so not a word of the locale. */
const DIRECTION_MARK = { up: '↑', down: '↓', either: '↕' } as const

/**
 * **His price alerts on today's tab** (5L-D part B): the «هشدار قیمت» button, then one dense row per alert — symbol,
 * which way, the level, his note, and its state: «فعال», «فعال شد» with the time and the price that reached it, or
 * «منقضی‌شده», muted. An armed one can be ended by him («منقضی کردن», D-575); a fired or expired one can be armed
 * again; any can be deleted, after a question.
 *
 * Today only: an alert is about the price from now on, and a past day's tab is a record. While one is armed the list
 * is read again on the guard's own beat, so «فعال شد» appears without a reload.
 */
export function PriceAlerts({ accountId, instruments }: { accountId: string; instruments: readonly Instrument[] }) {
  const words = useWords(PRICE_ALERT_WORDS)
  const errorText = useErrorText()
  const alerts = useResource((signal) => readPriceAlerts(accountId, signal), [accountId])
  const { reload } = alerts
  const [setting, setSetting] = useState(false)
  const [removing, setRemoving] = useState<PriceAlert | null>(null)
  const [error, setError] = useState<string | null>(null)
  const armed = alerts.data?.some((alert) => alert.state === 'armed') === true

  useEffect(() => {
    if (!armed) return
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [armed, reload])

  /** One press that changes an alert's state — armed again, or ended — with a refusal said under the list. */
  async function change(send: () => Promise<SetOutcome>, failed: string): Promise<void> {
    setError(null)
    try {
      const outcome = await send()
      if (outcome.state === 'refused') setError(String(words.refused[outcome.reason]))
      reload()
    } catch (cause: unknown) {
      setError(errorText(cause, failed))
    }
  }

  return (
    <section className={styles.strip} aria-label={words.list} data-price-alerts>
      <div className={styles.head}>
        <Button size="sm" variant="ghost" disabled={instruments.length === 0} data-price-alert-open onClick={() => { setSetting(true) }}>{words.open}</Button>
        {instruments.length === 0 && <span className={styles.hint}>{words.noSymbols}</span>}
      </div>
      {alerts.data !== null && alerts.data.length > 0 && (
        <ul className={styles.rows}>
          {alerts.data.map((alert) => (
            <li key={alert.id} className={styles.row} data-price-alert={alert.state}>
              <span className={styles.level} dir="ltr">{alert.symbol} {DIRECTION_MARK[alert.direction]} {formatScaled(alert.price_scaled, alert.price_scale)}</span>
              <span className={styles.note} dir="auto">{alert.note}</span>
              <span className={styles.state}>
                {alert.state === 'fired'
                  ? words.state.fired(clockTime(alert.fired_at ?? ''), alert.fired_quote_scaled === null ? '?' : formatScaled(alert.fired_quote_scaled, alert.price_scale))
                  : words.state[alert.state]}
                {alert.multi_day === 1 && <span className={styles.hint}> · {words.multiDayMark}</span>}
              </span>
              <span className={styles.actions}>
                {alert.state === 'armed' && <Button size="sm" variant="ghost" data-price-alert-expire onClick={() => { void change(() => expirePriceAlert(accountId, alert.id), words.expireError) }}>{words.expire}</Button>}
                {alert.state !== 'armed' && <Button size="sm" variant="ghost" data-price-alert-rearm onClick={() => { void change(() => rearmPriceAlert(accountId, alert.id), words.rearmError) }}>{words.rearm}</Button>}
                <IconButton icon="delete" label={words.remove} data-price-alert-remove onClick={() => { setRemoving(alert) }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
      {setting && (
        <PriceAlertDialog accountId={accountId} instruments={instruments} symbol={null} cardId={null}
          onClose={() => { setSetting(false) }} onSet={() => { setSetting(false); reload() }} />
      )}
      {removing !== null && <RemoveDialog accountId={accountId} alert={removing} onClose={() => { setRemoving(null) }} onRemoved={() => { setRemoving(null); reload() }} />}
    </section>
  )
}

/**
 * **The «هشدار قیمت» row's place on any other day** (FIELD-3 item 2, D-638): the button's row, empty, at its height —
 * so a past day's cards start where today's do. Nothing in it to read or press.
 */
export function PriceAlertsReserved() {
  return <div className={styles.head} aria-hidden="true" data-price-alerts-reserved />
}

/** Deleting one is asked first (rule 6). An alert has nothing of its own beneath it: what it fired stays in the log. */
function RemoveDialog({ accountId, alert, onClose, onRemoved }: { accountId: string; alert: PriceAlert; onClose: () => void; onRemoved: () => void }) {
  const words = useWords(PRICE_ALERT_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })

  async function remove(): Promise<void> {
    setState({ busy: true, error: null })
    try {
      await deletePriceAlert(accountId, alert.id)
      onRemoved()
    } catch (cause: unknown) {
      setState({ busy: false, error: errorText(cause, words.removeError) })
    }
  }

  return (
    <Dialog open title={words.removeTitle} onClose={onClose} footer={
      <>
        <Button variant="secondary" onClick={onClose}>{common.delete.keep}</Button>
        <Button variant="danger" disabled={state.busy} data-price-alert-remove-confirm onClick={() => { void remove() }}>{state.busy ? common.delete.deleting : words.remove}</Button>
      </>
    }>
      <p className={styles.intro}>{words.removeBody(`${alert.symbol} ${formatScaled(alert.price_scaled, alert.price_scale)}`)}</p>
      {state.error !== null && <p className={styles.error} role="alert">{state.error}</p>}
    </Dialog>
  )
}
