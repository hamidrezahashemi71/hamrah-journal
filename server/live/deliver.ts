import { planPushes, readerState, type OpenPush, type ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import { coalesce } from '../../shared/live-guard/notify/push-text.ts'
import { formatQueueLine, LINE_TTL_SECONDS, parseQueue, parseSent, QUEUE_FILE, readerFileOf, sentFileOf } from '../../shared/live-guard/notify/queue-line.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { PUSH_UNSENT } from '../../shared/schemas/alert-push.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getAlert } from '../repository/alert-events.ts'
import {
  accountsWithOpenPushes, linesAwaitingAck, listOpenPushes, markLineSent, markLineUnsent, markPendingUnsent, openMissingPushes, queuePushes,
} from '../repository/alert-pushes.ts'
import { isMutedToday } from '../repository/telegram-skips.ts'
import type { NotifyFiles } from './notify-files.ts'
import type { TelegramDelivery } from './telegram-delivery.ts'
import type { Toast } from './toast.ts'

/**
 * **Where a fired alert goes beyond the day view** (5L-A-2; spec §3: level 2 = + Windows toast + phone, level 3 =
 * + terminal Alert and sound). Called by the guard's tick on **every** tick — also one that found no terminal — after
 * it stored what fired. A level-1 alert goes nowhere from here.
 *
 * Each tick, in this order — the order is the guarantee:
 *
 * 1. **Every recent level-2 or level-3 alert that has no push row gets one** (`pending`) — asked of the table, not of
 *    what the tick handed on, so a process that died between storing an alert and opening its push loses nothing
 *    (`data-integrity-reviewer`). What the tick did hand on is one Windows toast.
 * 2. **Every account with an open push is settled, not only the one MetaTrader is on.** An alert queued for the
 *    account he was on a minute ago would otherwise sit `queued` for good, and the day view would say nothing — the
 *    review's SEVERE finding. Each account is read by its own login's files.
 * 3. **The EA's acknowledgements are read first**, so a line it sent while the journal was down is `sent` before
 *    anything asks whether it expired — and one already given up as expired is corrected when its acknowledgement
 *    turns up late.
 * 4. **The plan** (`planPushes`): which queued lines are given up, which pending alerts will not go, and the one line
 *    to write.
 * 5. **The row before the file.** The alerts are marked `queued` on the line, and only then is the line appended. A
 *    crash between the two leaves a queued row whose line was never written: it expires and shows as unsent. The
 *    other order could write the line, lose the mark, and push the same alerts again on the next start — and "sent
 *    once" is the rule that may not break.
 *
 * It answers the recorder's state for the watched login, which the status line shows.
 */
export interface DeliveryDeps {
  readonly db: Db
  readonly files: NotifyFiles
  readonly toast: Toast
  /** The third transport (5L-D part C): never awaited, never in the toast's or the queue's way. Absent, nothing goes to Telegram. */
  readonly telegram?: TelegramDelivery
  readonly newId: () => string
  readonly report?: (cause: unknown) => void
}

export type Deliver = (input: {
  /** The account MetaTrader is on, when the guard is watching one — null when there is no terminal, or no bound login. */
  readonly watched: { readonly account: Account; readonly login: number } | null
  /** The alerts this tick stored: its toast. */
  readonly fired: readonly AlertEvent[]
  readonly now: Date
}) => ReaderState

export const TOAST_TITLE = 'Hamrah Journal'
/** How far back a late acknowledgement may still correct a line given up as expired. */
const LATE_ACK_SECONDS = 86_400
const unixOf = (instant: string): number => Math.floor(Date.parse(instant) / 1000)

export function createDelivery(deps: DeliveryDeps): Deliver {
  const report = deps.report ?? console.error
  /** The last state read off each login's heartbeat, for the instant the EA is caught rewriting it. */
  const lastReader = new Map<number, ReaderState>()

  function readerOf(login: number | null, nowUnix: number): ReaderState {
    if (login === null) return 'never'
    const heartbeat = deps.files.read(readerFileOf(login))
    // There, and empty: the EA truncates the file an instant before it writes the line. Not a silence.
    const state = heartbeat === '' ? (lastReader.get(login) ?? 'silent') : readerState(heartbeat, nowUnix)
    lastReader.set(login, state)
    return state
  }

  function settle(account: Account, login: number | null, at: string, nowUnix: number): ReaderState {
    const awaited = login === null ? [] : linesAwaitingAck(deps.db, account.id, nowUnix - LATE_ACK_SECONDS)
    if (login !== null && awaited.length > 0) {
      const waiting = new Set(awaited)
      for (const ack of parseSent(deps.files.read(sentFileOf(login)) ?? '')) {
        if (!waiting.has(ack.line_id)) continue
        if (ack.pushed) markLineSent(deps.db, ack.line_id, at)
        else markLineUnsent(deps.db, ack.line_id, ack.error > 0 ? ack.error : PUSH_UNSENT.refusedWithoutCode, at)
      }
    }

    const reader = readerOf(login, nowUnix)
    const open: OpenPush[] = listOpenPushes(deps.db, account.id).flatMap((push) => {
      const alert = getAlert(deps.db, push.alert_id)
      if (alert === null || (push.state !== 'pending' && push.state !== 'queued')) return []
      return [{ alert_id: push.alert_id, state: push.state, line_id: push.line_id, fired_unix: unixOf(alert.occurred_at), updated_unix: unixOf(push.updated_at), alert }]
    })
    if (open.length === 0) return reader

    const somethingWaits = reader === 'answering' && open.some((push) => push.state === 'pending')
    const plan = planPushes({
      open, reader, nowUnix, login: login ?? 0, currency: account.currency, lineId: deps.newId(),
      queue: somethingWaits ? parseQueue(deps.files.read(QUEUE_FILE) ?? '') : [],
    })
    for (const lineId of plan.expiredLines) markLineUnsent(deps.db, lineId, PUSH_UNSENT.expired, at)
    for (const one of plan.unsent) markPendingUnsent(deps.db, one.alert_id, one.error_code, at)
    if (plan.write !== null) {
      queuePushes(deps.db, plan.write.alert_ids, plan.write.line.line_id, at)
      try {
        deps.files.appendQueue(formatQueueLine(plan.write.line))
      } catch (cause: unknown) {
        // The row says queued and no line carries it: it expires as unsent, and is shown. Never written twice.
        report(cause)
      }
    }
    return reader
  }

  return ({ watched, fired, now }) => {
    const at = nowIsoWithOffset(now)
    const nowUnix = Math.floor(now.getTime() / 1000)

    openMissingPushes(deps.db, at, nowUnix - LINE_TTL_SECONDS)
    // One silence quiets the alert everywhere (UX-8 B1, D-981): the toast skips what he silenced for its broker day.
    const loud = fired.filter((alert) => alert.level >= 2 && !isMutedToday(deps.db, alert))
    if (loud.length > 0 && watched !== null) deps.toast(TOAST_TITLE, coalesce(loud, watched.account.currency).text)
    try {
      deps.telegram?.deliver({ fired, now })
    } catch (cause: unknown) {
      report(cause) // a secrets file or a row that could not be read: the phone queue below still settles
    }

    let reader: ReaderState = 'never'
    const others = accountsWithOpenPushes(deps.db).filter((id) => id !== watched?.account.id)
    if (watched !== null) reader = settle(watched.account, watched.login, at, nowUnix)
    for (const id of others) {
      const account = getAccount(deps.db, id)
      // One account's unreadable file must not keep the next one from settling.
      try {
        if (account !== null) settle(account, account.mt5_account_number, at, nowUnix)
      } catch (cause: unknown) {
        report(cause)
      }
    }
    return reader
  }
}
