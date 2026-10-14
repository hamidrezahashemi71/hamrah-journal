import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { AppLanguage, TelegramLanguage } from '../../shared/schemas/telegram-settings.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { nameWithoutLogin } from '../domain/day-export/names.ts'
import { getAccount } from '../repository/accounts.ts'
import { countTelegramTry, dueTelegramSends, markTelegramFailed, markTelegramSent, openMissingTelegramSends, openTelegramSend } from '../repository/telegram-sends.ts'
import type { AppLanguageStore } from './app-language.ts'
import type { TelegramSend, TelegramStore } from './telegram.ts'
import { languageOf, telegramLine } from './telegram-text.ts'

/**
 * **The alerts of a tick, on their way to Telegram** (5L-D part C, D-553) — called by `deliver.ts` on every tick,
 * beside the toast and the phone queue, and never in their way.
 *
 * - **Only an alert stored on this tick is opened**, and only of a level he chose (default 2 and 3): turning Telegram
 *   on never sends the day's older alerts.
 * - **The request is not awaited.** A slow proxy holds nothing up: the toast and the queue are written on this tick
 *   whatever Telegram does.
 * - **A try is counted before it goes out** (`telegram_sends`), with its retry's time ten seconds on. A failed first try
 *   is sent again on the first tick at or after that — one retry, no timer of its own (D-386's one loop) — and a second
 *   failure is stored as `failed` with the rule in the log line and the reason, both with no secret in them.
 * - **One message per account per tick**: its lines are the alerts' sentences as the day view says them, in the
 *   language he chose — Farsi, English, or the app's at send time (WRAP-2 item 1, D-564) — under the level and the
 *   account's name with its login masked. The phone push keeps D-159's English line; this no longer borrows it.
 */
export interface TelegramDelivery {
  deliver(input: { readonly fired: readonly AlertEvent[]; readonly now: Date }): void
}

export const RETRY_AFTER_SECONDS = 10
/** How far back an alert left without its send row is still sent: a restart's worth, never the day. */
const MISSING_WITHIN_SECONDS = 60

export function createTelegramDelivery(deps: {
  readonly db: Db
  readonly store: TelegramStore
  readonly send: TelegramSend
  /** The language the app last showed — «زبان فعلی اپ». */
  readonly appLanguage: Pick<AppLanguageStore, 'read'>
  /** When an answer came back. */
  readonly now: () => Date
  readonly report?: (cause: unknown) => void
}): TelegramDelivery {
  const report = deps.report ?? console.error
  /** Tries still waiting for their answer, so a tick that comes before the answer does not send them again. */
  const inFlight = new Set<string>()

  function textOf(accountId: string, alerts: readonly AlertEvent[], chosen: TelegramLanguage): string | null {
    const account = getAccount(deps.db, accountId)
    if (account === null) return null
    const level = Math.max(...alerts.map((alert) => alert.level))
    const name = nameWithoutLogin(account.name, account.mt5_account_number)
    const language: AppLanguage = languageOf(chosen, () => deps.appLanguage.read())
    return [`Hamrah L${String(level)} - ${name}`, ...alerts.map((alert) => telegramLine(alert, language, account.currency))].join('\n')
  }

  return {
    deliver({ fired, now }) {
      const settings = deps.store.read()
      if (settings === null) return
      const at = nowIsoWithOffset(now)
      const nowUnix = Math.floor(now.getTime() / 1000)
      for (const alert of fired) if (settings.levels.includes(alert.level)) openTelegramSend(deps.db, alert.id, at)
      // And any recent one a stopped process left without its row — a minute back, never the day (as the pushes do).
      openMissingTelegramSends(deps.db, settings.levels, nowUnix - MISSING_WITHIN_SECONDS, at)

      const due = dueTelegramSends(deps.db, nowUnix).filter(({ send }) => !inFlight.has(send.alert_id))
      const byAccount = new Map<string, { alerts: AlertEvent[]; tries: Map<string, number> }>()
      for (const { send, alert } of due) {
        // A second try that never answered — the journal stopped while it was out: its time is up, and it is not tried a third time.
        if (send.attempts >= 2) {
          markTelegramFailed(deps.db, send.alert_id, 'no answer from the second try', at)
          continue
        }
        // Counted before it goes out — and a try that could not be counted does not go out.
        if (countTelegramTry(deps.db, send.alert_id, send.attempts + 1, nowIsoWithOffset(new Date(now.getTime() + RETRY_AFTER_SECONDS * 1000)), at) !== 1) continue
        const group = byAccount.get(alert.account_id) ?? { alerts: [], tries: new Map<string, number>() }
        group.alerts.push(alert)
        group.tries.set(send.alert_id, send.attempts + 1)
        byAccount.set(alert.account_id, group)
      }

      for (const [accountId, { alerts, tries }] of byAccount) {
        const text = textOf(accountId, alerts, settings.language)
        if (text === null) continue
        for (const id of tries.keys()) inFlight.add(id)
        void deps.send(settings, text).then((outcome) => {
          const when = nowIsoWithOffset(deps.now())
          for (const [id, attempt] of tries) {
            if (outcome.ok) markTelegramSent(deps.db, id, when)
            else if (attempt >= 2) markTelegramFailed(deps.db, id, outcome.error, when)
          }
          if (!outcome.ok) report(new Error(`[telegram] ${alerts.map((alert) => alert.rule).join(', ')} not sent (try ${String(Math.max(...tries.values()))} of 2): ${outcome.error}`))
        }).catch(report).finally(() => {
          for (const id of tries.keys()) inFlight.delete(id)
        })
      }
    },
  }
}
