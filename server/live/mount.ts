import type { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import { DAY_CONTEXT_PATH, dayContextRoutes } from '../http/day-context-routes.ts'
import { DAY_MOOD_PATH, dayMoodRoutes } from '../http/day-mood-routes.ts'
import { NEWS_DAYS_PATH, newsDayRoutes } from '../http/news-day-routes.ts'
import { mountLive } from '../http/live-routes.ts'
import { PRICE_ALERTS_PATH, priceAlertRoutes } from '../http/price-alert-routes.ts'
import { TELEGRAM_PATH, telegramRoutes } from '../http/telegram-routes.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createLiveSource } from '../terminal/live-source.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'
import type { CalendarSource } from './calendar-source.ts'
import { createDelivery } from './deliver.ts'
import { guardEnabled, startGuardLoop } from './loop.ts'
import { createNewsPass } from './news.ts'
import { createNotifyFiles, notifyFolder } from './notify-files.ts'
import { createPricePass } from './prices.ts'
import { createShotFiles, shotsFolder } from './shot-files.ts'
import { createShotPass } from './shots.ts'
import { createAppLanguageStore } from './app-language.ts'
import { createTelegramDelivery } from './telegram-delivery.ts'
import { createTelegramSend, createTelegramStore } from './telegram.ts'
import { createGuard } from './tick.ts'
import { createToast } from './toast.ts'
import { createReminderPass } from '../reminders/pass.ts'

export interface LiveGuardWiring {
  readonly app: Hono
  readonly db: Db
  /** Where the recorder's chart pictures are stored once they are on their cards (5L-C). */
  readonly mediaRoot: string
  /** Where his Telegram bot token is kept — `data/secrets/`, in no backup and no export (5L-D, D-553). */
  readonly secretsRoot: string
  /** The data root: the language the app last showed is kept in it, for Telegram's «زبان فعلی اپ» (WRAP-2). */
  readonly dataRoot: string
  readonly env: NodeJS.ProcessEnv
  /** The recorder's calendar, the one reader the news alerts and the news-day marks share (WRAP-2). */
  readonly calendar: CalendarSource
  readonly connectorUrl: string
  readonly terminal: TerminalSource
  readonly bars: BarsSource
  readonly stops: StopFileSource
  readonly newId: () => string
  /** Where this journal is opened — a reminder's Telegram message links to its note's day there (FIELD-1C). */
  readonly origin: string
  /** The day's first backup, as a write through the app takes it (5L-B, D-212). */
  readonly afterWrite: () => void
}

/**
 * **The live risk guard, wired** (5L-A, D-386) — moved out of `main.ts` whole, unchanged, when that file reached the
 * ~250-line rule (WRAP-1). The one thing in the process that reads MetaTrader on a timer, by the owner's ruling of
 * 2026-10-08 for the live features only. It reads, judges and stores alerts; it never trades and blocks nothing.
 * Mounted beside `createApp` for D-241's reason, and off under `HAMRAH_LIVE_GUARD=off` — which every test run sets.
 * Answers whether the guard runs, which the start-up lines print.
 *
 * **One loop, two passes** (FIELD-1C, D-588): the same tick first rings the #note reminders that are due — whether or
 * not a guard runs, since a Telegram reminder rings whenever the journal service runs — then, when it is on, the guard.
 * Still one timer (`loop.ts`), still no tick over another; a reminder pass that throws is reported and the guard's tick
 * still runs.
 */
export function mountLiveGuard({ app, db, mediaRoot, dataRoot, secretsRoot, env, calendar, connectorUrl, terminal, bars, stops, newId, origin, afterWrite }: LiveGuardWiring): boolean {
  const on = guardEnabled(env)
  const files = createNotifyFiles(notifyFolder(env))
  const quotes = createQuoteSource(connectorUrl)
  // Telegram (5L-D part C): the server sends it, through his proxy when he set one; the token stays in `secrets/`.
  const store = createTelegramStore(secretsRoot)
  const send = createTelegramSend()
  // «زبان فعلی اپ» (WRAP-2): the language the page last reported, kept beside the database — a preference, in no backup.
  const appLanguage = createAppLanguageStore(dataRoot)
  const telegram = createTelegramDelivery({ db, store, send, appLanguage, now: () => new Date() })
  // Level 2 and 3 alerts also go out: a Windows toast from here, and the recorder EA's queue in MetaTrader's Common folder (5L-A-2).
  const deliver = createDelivery({ db, files, toast: createToast(), telegram, newId })
  // The recorder's chart pictures in MetaTrader's Common folder, onto their cards (5L-C, D-547).
  const shots = createShotPass({ db, files: createShotFiles(shotsFolder(env)), mediaRoot, now: () => new Date(), newId, afterWrite })
  // The recorder's calendar (R22/R23) and his price alerts against MetaTrader's quote (R24), 5L-D.
  const news = createNewsPass({ db, calendar })
  const prices = createPricePass({ db, quotes })
  const guard = createGuard({ db, live: createLiveSource(connectorUrl), terminal, bars, stops, now: () => new Date(), newId, deliver, afterWrite, shots, news, prices })
  mountLive(app, { db, now: () => new Date(), status: () => (on ? guard.status() : { state: 'off' }) })
  app.route(PRICE_ALERTS_PATH, priceAlertRoutes({ db, quotes, now: () => new Date(), newId }))
  app.route(TELEGRAM_PATH, telegramRoutes({ db, now: () => new Date(), store, send, appLanguage }))
  // The day's context the sizing reads (CTX-1): mounted whether the loop runs or not — the calculator sizes by it too.
  app.route(DAY_CONTEXT_PATH, dayContextRoutes({ db, now: () => new Date(), newId }))
  // «حال و هوا» (FIELD-1F): beside the context, by its rule for "today" — a journal read and write only.
  app.route(DAY_MOOD_PATH, dayMoodRoutes({ db, now: () => new Date(), newId }))
  // Which days are news days (WRAP-2): the calendar file read, whether the loop runs or not.
  app.route(NEWS_DAYS_PATH, newsDayRoutes({ db, calendar }))
  // «یادآور» on a #note (FIELD-1C): rung by the same loop, sent through the same Telegram store and request.
  const reminders = createReminderPass({ db, store, send, appLanguage, origin, now: () => new Date() })
  startGuardLoop({
    tick: async () => {
      try {
        reminders.tick(new Date())
      } catch (cause: unknown) {
        console.error(cause)
      }
      if (on) await guard.tick()
    },
  })
  return on
}
