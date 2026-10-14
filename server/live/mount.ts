import type { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import { DAY_CONTEXT_PATH, dayContextRoutes } from '../http/day-context-routes.ts'
import { mountLive } from '../http/live-routes.ts'
import { PRICE_ALERTS_PATH, priceAlertRoutes } from '../http/price-alert-routes.ts'
import { TELEGRAM_PATH, telegramRoutes } from '../http/telegram-routes.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createLiveSource } from '../terminal/live-source.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'
import { createDelivery } from './deliver.ts'
import { guardEnabled, startGuardLoop } from './loop.ts'
import { createNewsPass } from './news.ts'
import { createNotifyFiles, notifyFolder } from './notify-files.ts'
import { createPricePass } from './prices.ts'
import { createShotFiles, shotsFolder } from './shot-files.ts'
import { createShotPass } from './shots.ts'
import { createTelegramDelivery } from './telegram-delivery.ts'
import { createTelegramSend, createTelegramStore } from './telegram.ts'
import { createGuard } from './tick.ts'
import { createToast } from './toast.ts'

export interface LiveGuardWiring {
  readonly app: Hono
  readonly db: Db
  /** Where the recorder's chart pictures are stored once they are on their cards (5L-C). */
  readonly mediaRoot: string
  /** Where his Telegram bot token is kept — `data/secrets/`, in no backup and no export (5L-D, D-553). */
  readonly secretsRoot: string
  readonly env: NodeJS.ProcessEnv
  readonly connectorUrl: string
  readonly terminal: TerminalSource
  readonly bars: BarsSource
  readonly stops: StopFileSource
  readonly newId: () => string
  /** The day's first backup, as a write through the app takes it (5L-B, D-212). */
  readonly afterWrite: () => void
}

/**
 * **The live risk guard, wired** (5L-A, D-386) — moved out of `main.ts` whole, unchanged, when that file reached the
 * ~250-line rule (WRAP-1). The one thing in the process that reads MetaTrader on a timer, by the owner's ruling of
 * 2026-10-08 for the live features only. It reads, judges and stores alerts; it never trades and blocks nothing.
 * Mounted beside `createApp` for D-241's reason, and off under `HAMRAH_LIVE_GUARD=off` — which every test run sets.
 * Answers whether the loop runs, which the start-up lines print.
 */
export function mountLiveGuard({ app, db, mediaRoot, secretsRoot, env, connectorUrl, terminal, bars, stops, newId, afterWrite }: LiveGuardWiring): boolean {
  const on = guardEnabled(env)
  const files = createNotifyFiles(notifyFolder(env))
  const quotes = createQuoteSource(connectorUrl)
  // Telegram (5L-D part C): the server sends it, through his proxy when he set one; the token stays in `secrets/`.
  const store = createTelegramStore(secretsRoot)
  const send = createTelegramSend()
  const telegram = createTelegramDelivery({ db, store, send, now: () => new Date() })
  // Level 2 and 3 alerts also go out: a Windows toast from here, and the recorder EA's queue in MetaTrader's Common folder (5L-A-2).
  const deliver = createDelivery({ db, files, toast: createToast(), telegram, newId })
  // The recorder's chart pictures in MetaTrader's Common folder, onto their cards (5L-C, D-547).
  const shots = createShotPass({ db, files: createShotFiles(shotsFolder(env)), mediaRoot, now: () => new Date(), newId, afterWrite })
  // The recorder's calendar (R22/R23) and his price alerts against MetaTrader's quote (R24), 5L-D.
  const news = createNewsPass({ db, files })
  const prices = createPricePass({ db, quotes })
  const guard = createGuard({ db, live: createLiveSource(connectorUrl), terminal, bars, stops, now: () => new Date(), newId, deliver, afterWrite, shots, news, prices })
  mountLive(app, { db, now: () => new Date(), status: () => (on ? guard.status() : { state: 'off' }) })
  app.route(PRICE_ALERTS_PATH, priceAlertRoutes({ db, quotes, now: () => new Date(), newId }))
  app.route(TELEGRAM_PATH, telegramRoutes({ store, send }))
  // The day's context the sizing reads (CTX-1): mounted whether the loop runs or not — the calculator sizes by it too.
  app.route(DAY_CONTEXT_PATH, dayContextRoutes({ db, now: () => new Date(), newId }))
  if (on) startGuardLoop(guard)
  return on
}
