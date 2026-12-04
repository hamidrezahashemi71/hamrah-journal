import type { Hono } from 'hono'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import { createClaudeClient } from '../ai/claude.ts'
import { createAiKeyStore } from '../ai/key-store.ts'
import { createEveningPass } from '../ai/evening-pass.ts'
import { createMorningPass } from '../ai/morning-pass.ts'
import type { EveningRefusal, MorningRefusal } from '../../shared/ai/wire.ts'
import type { Db } from '../db/connection.ts'
import { AI_PATH, aiRoutes } from '../http/ai-routes.ts'
import { DAY_CONTEXT_PATH, dayContextRoutes } from '../http/day-context-routes.ts'
import { DAY_MOOD_PATH, dayMoodRoutes } from '../http/day-mood-routes.ts'
import { ROUTINE_PATH, routineRoutes } from '../http/routine-routes.ts'
import { NEWS_DAYS_PATH, newsDayRoutes } from '../http/news-day-routes.ts'
import { mountLive } from '../http/live-routes.ts'
import { PRICE_ALERTS_PATH, priceAlertRoutes } from '../http/price-alert-routes.ts'
import { TELEGRAM_PATH, telegramRoutes } from '../http/telegram-routes.ts'
import { folderPickerFor } from '../export/pick-folder.ts'
import { createOhlcBarsSource, type BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createLiveSource } from '../terminal/live-source.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'
import type { CalendarSource } from './calendar-source.ts'
import { createDelivery } from './deliver.ts'
import { createFillVoice } from './fill-voice.ts'
import { createOrderEndVoice } from './order-end-voice.ts'
import { guardEnabled, loopTick, startGuardLoop } from './loop.ts'
import { getVoices } from '../repository/guard-settings.ts'
import { listFreshPlanTrades } from '../repository/plan-fills.ts'
import { listFreshOrderEnds } from '../repository/order-ends.ts'
import { createNewsPass } from './news.ts'
import { createNotifyFiles, notifyFolder } from './notify-files.ts'
import { createPricePass } from './prices.ts'
import { createShotFiles, shotsFolder } from './shot-files.ts'
import { createShotPass } from './shots.ts'
import { createAppLanguageStore } from './app-language.ts'
import { createTelegramDelivery } from './telegram-delivery.ts'
import { createTelegramSend, createTelegramStore, type TelegramStore } from './telegram.ts'
import { rememberingPositions } from './last-positions.ts'
import { createGuard, type Guard } from './tick.ts'
import type { Toast } from './toast.ts'
import { mountTips } from '../tips/mount.ts'
import { DESK_DOOR_OFF, TIP_WINDOW_OFF, type DeskDoor, type TipWindow } from '../tips/window.ts'
import { createReminderPass } from '../reminders/pass.ts'
import { mountExecutor } from '../executor/mount.ts'
import { mountPlanLapse } from '../plan-lapse/mount.ts'
import { CHECKLIST_PATH, checklistRoutes } from '../http/terminal-checklist.ts'
import { createInstrumentAuto, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { createOutcomePass } from '../breakouts/outcome-pass.ts'
import { EDGE_HEALTH_PATH, edgeHealthRoutes } from '../http/edge-health-routes.ts'
import { createBreakoutPass } from '../breakouts/pass.ts'
import { createConditionPass } from '../plan-conditions/pass.ts'
import { createEdgeHealthPass, createOutcomeDaysPass, createSignalNotice, createSignalPass, signalNoticeReads, SIGNALS_PATH, signalRoutes, watchedOf, type Watched } from '../signals/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { createPrepFiles, prepFolder } from '../prep/files.ts'
import { createPrepPass } from '../prep/pass.ts'
import { mountPlanLines } from '../plan-lines/pass.ts'
import { PREP_PATH, prepRoutes } from '../http/prep-routes.ts'

export interface LiveGuardWiring {
  readonly app: Hono
  readonly db: Db
  /** Where the recorder's chart pictures are stored once they are on their cards (5L-C). */
  readonly mediaRoot: string
  /** Where his Telegram bot token is kept — `data/secrets/`, in no backup and no export (5L-D, D-553). */
  readonly secretsRoot: string
  /** The data root: the language the app last showed is kept in it, for Telegram's «زبان فعلی اپ» (WRAP-2). */
  readonly dataRoot: string
  /** Where the folder dialog of the shadow signals' CSV starts (SIG-HIST-1, D-1076) — the stats CSV's own. */
  readonly exportRoot?: string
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
  /** Where the Telegram token is read from: `secrets/` by default; the SIM journal's holds none, ever (D-736). */
  readonly telegramStore?: TelegramStore | undefined
  /** The Windows toast for level 2 and 3 alerts: createToast() in his journal, nothing in the simulator's (D-752). */
  readonly toast: Toast
  /** The mentor's rotation window (MENTOR-1B): his journal's on Windows only (`alertOutputsFor`). */
  readonly tipWindow?: TipWindow
  /** SIM only: its broker charges no commission, so the send gates may price a plan before the first deal (D-747). */
  readonly commissionFree?: boolean
  /** His journal or the simulator's: «گفت‌وگو» is off in the simulator — nothing is spent on a replayed day (D-803). */
  readonly instance: JournalInstance
  /** The instruments' own confirmations (TERM-1, D-831): the one pass `mountTerminal` made, shared with day sync. */
  readonly instruments?: InstrumentAuto
  /** The host's own clock: `Date.now` in his journal, the real one in the simulator's — the BRK passes' pair of reads (D-880). */
  readonly hostNowMs: () => number
  /** The simulator's own passes on this loop — the mechanical player (SIM-4); none in his journal. */
  readonly extraPasses?: readonly LoopPass[] | undefined
  /** Arms the one loop: `startGuardLoop` in a start. Only an in-process test passes another, so it arms no timer (D-958). */
  readonly startLoop?: ((guard: Pick<Guard, 'tick'>) => void) | undefined
}

/** A pass on the one loop, for the account the guard watches; its writes re-read the day view through `breakouts_at`. */
export interface LoopPass {
  tick(now: Date, watched: Watched | null): void
  changedAt(): string | null
}

/**
 * **The live risk guard, wired** (5L-A, D-386) — moved out of `main.ts` whole, unchanged, when that file reached the
 * ~250-line rule (WRAP-1). The one thing in the process that reads MetaTrader on a timer, by the owner's ruling of
 * 2026-10-08 for the live features only. It reads, judges and stores alerts; it never trades and blocks nothing.
 * Mounted beside `createApp` for D-241's reason, and off under `HAMRAH_LIVE_GUARD=off` — which every test run sets.
 * Answers what it armed — the loop's passes by name and whether the guard runs (`LoopArmed`, VERIFY-3b).
 *
 * **One loop, its passes, then the guard** (FIELD-1C, D-588; EXEC-1, D-709): the same tick first rings the #note
 * reminders that are due, closes the open plans whose moment has come (UX-11 item 14, D-1030 — in the morning sweep's
 * place; off under `HAMRAH_PLAN_LAPSE=off`), and reads the plan
 * executor's answers and writes its cancels (EXEC-1) — each whether or not a guard runs — then, when it is on, the
 * guard, whose judgings feed the executor's gates. Still one timer (`loop.ts`), still no tick over another; a pass that
 * throws is reported and the rest of the tick still runs. It never trades: the executor only writes request files. After
 * the guard, whatever its tick did, a plan's fill is heard (`fill-voice.ts`, DESK-NOTIFY-1, D-1098) — a reader, never a writer.
 *
 * **SIG-A's shadow pass** (D-856) rides the same tick on the account the guard watches: the SP2L signals and the 09:30
 * proposal, written and never alerted — its `changedAt` joins the status as `signals_at`, so the day view re-reads (S4).
 * **SIG-A's condition engine** (D-860) beside it: each watched plan's rules on the same bars, the positions from the
 * guard's own last read — `conditions_at` in the status. It runs in the simulator too; the shadow pass does not.
 * **BRK-1's pass** (D-872) beside it, mounted as it is: each pending breakout snapshot filled once — `breakouts_at`.
 * **BRK-2's** (D-878) after it: each #plan's outcome stamped once its broker day is over — the later of the two is
 * `breakouts_at`, so the day view re-reads with no new field and nothing on the strip.
 */
export function mountLiveGuard({ app, db, mediaRoot, dataRoot, exportRoot = dataRoot, secretsRoot, env, calendar, connectorUrl, terminal, bars, stops, newId, origin, afterWrite, telegramStore, toast, tipWindow = TIP_WINDOW_OFF, commissionFree, instance, instruments = createInstrumentAuto({ db, terminal }), hostNowMs, extraPasses = [], startLoop = startGuardLoop }: LiveGuardWiring): LoopArmed {
  const on = guardEnabled(env)
  const files = createNotifyFiles(notifyFolder(env))
  const quotes = createQuoteSource(connectorUrl)
  // Telegram (5L-D part C): the server sends it, through his proxy when he set one; the token stays in `secrets/`.
  const store = telegramStore ?? createTelegramStore(secretsRoot)
  const send = createTelegramSend()
  // «زبان فعلی اپ» (WRAP-2): the language the page last reported, kept beside the database — a preference, in no backup.
  const appLanguage = createAppLanguageStore(dataRoot)
  const telegram = createTelegramDelivery({ db, store, send, appLanguage, now: () => new Date() })
  // Level 2 and 3 alerts also go out: a Windows toast from here, and the recorder EA's queue in MetaTrader's Common folder (5L-A-2).
  const deliver = createDelivery({ db, files, toast, telegram, newId })
  // The recorder's chart pictures in MetaTrader's Common folder, onto their cards (5L-C, D-547).
  const shots = createShotPass({ db, files: createShotFiles(shotsFolder(env)), mediaRoot, now: () => new Date(), newId, afterWrite })
  // The recorder's calendar (R22/R23) and his price alerts against MetaTrader's quote (R24), 5L-D.
  const news = createNewsPass({ db, calendar })
  const prices = createPricePass({ db, quotes })
  // The journal's one desktop door (EXEC-CANCEL-1, D-1090): late-bound — the executor is mounted before the tips that build it.
  let door: DeskDoor = DESK_DOOR_OFF
  // The plan executor (EXEC-1): request files into MetaTrader's Common folder on his press; the guard's judgings feed its gates.
  const executor = mountExecutor({ app, db, env, secretsRoot, quotes, instance, calendar, commissionFree, notice: { say: (request) => { door.say(request) }, language: () => appLanguage.read() } })
  // SIG-A (D-852, D-856): M1 bars with their open and close, read by the shadow pass (off in the simulator) and the
  // condition engine (D-860, on in it), which takes the open positions from the guard's own read.
  const ohlc = createOhlcBarsSource(connectorUrl)
  const live = rememberingPositions(createLiveSource(connectorUrl))
  // DESK-NOTIFY-1 part A (D-1136): a new signal on the desktop, by his switch — the door handed in, never imported by the module.
  const notice = createSignalNotice({ ...signalNoticeReads(db), door: { say: (request) => { door.say(request) }, calmHeld: (accountId, nowMs) => door.calmHeld(accountId, nowMs) }, judgedOf: executor.judgedOf, language: () => appLanguage.read(), origin })
  const signals = createSignalPass({ db, bars: ohlc, calendar, newId, sim: instance === 'SIM', notice })
  const conditions = createConditionPass({ db, bars: ohlc, quotes, positions: () => live.openPositions(), dealtOf: executor.dealtOf, newId })
  const breakouts = createBreakoutPass({ db, bars: ohlc, calendar, hostNowMs })
  const outcomes = createOutcomePass({ db, bars: ohlc, hostNowMs })
  // SIG-C (D-888): the declared candidate's weekly run and the taken signals' reconciliation — silent, off in the simulator.
  const edge = createEdgeHealthPass({ db, bars: ohlc, newId, sim: instance === 'SIM', otherReading: () => outcomeDays.reading() })
  // SIG-HIST-1 (D-1073): every shadow signal's outcome by the same rule, the day after its day — never beside the weekly read.
  const outcomeDays = createOutcomeDaysPass({ db, bars: ohlc, sim: instance === 'SIM', otherReading: () => edge.reading() })
  const guard = createGuard({ db, live, terminal, bars, stops, now: () => new Date(), newId, deliver, afterWrite, shots, news, prices, instruments, onJudged: executor.onJudged, endsOf: executor.endsOf, dayGateOf: executor.dayGateOf })
  // PREP-1 (D-939): the indicator's 09:30 files, read on the same tick — the run, its levels and the card, once; off in SIM.
  const prep = createPrepPass({ db, files: createPrepFiles(prepFolder(env)), calendar, status: () => (on ? guard.status() : { state: 'off' as const }), now: () => new Date(), newId, sim: instance === 'SIM' })
  // PLAN-LINES-1 (D-960), CHART-1 (D-1128): his plans, his levels and his indicator settings, written into the same folder for the
  // indicator to draw — his journal only, off in SIM. The module's one door (`mountPlanLines`): its pass and its routes.
  const planLines = mountPlanLines({ app, db, env, dataRoot, sim: instance === 'SIM' })
  app.route(PREP_PATH, prepRoutes({ db, now: () => new Date() }))
  // «آیا همه‌چیز وصل است؟» (TERM-1 item 3): beside the guard, for the recorder's heartbeat it reads and the pass it shares.
  app.route(CHECKLIST_PATH, checklistRoutes({ db, terminal, auto: instruments, files, now: () => new Date(), instance }))
  const { pass: tips, door: tipsDoor } = mountTips({ app, db, dataRoot, newId, afterWrite, window: tipWindow, language: () => appLanguage.read(), status: () => (on ? guard.status() : { state: 'off' }), origin })
  door = tipsDoor
  // «خواندن دوباره» (GUARD-READ-1, D-1147): his ask goes to the guard's count — refused while it is off; the route reads nothing.
  mountLive(app, { db, now: () => new Date(), readNow: (accountId) => (on ? guard.ask(accountId) : null), status: () => (on ? withPassStamps(guard.status(), laterOf(signals.changedAt(), outcomeDays.changedAt()), conditions.changedAt(), [breakouts, outcomes, tips, prep, ...extraPasses].map((pass) => pass.changedAt()).reduce(laterOf, null)) : { state: 'off' }) })
  app.route(SIGNALS_PATH, signalRoutes({ db, readingOf: (accountId) => signals.reading(accountId), withheldOf: (accountId) => outcomeDays.withheldOf(accountId), watching: (accountId) => watched()?.accountId === accountId, csv: { pickFolder: folderPickerFor(env), exportRoot, dataRoot, newId } }))
  app.route(EDGE_HEALTH_PATH, edgeHealthRoutes({ db }))
  app.route(PRICE_ALERTS_PATH, priceAlertRoutes({ db, quotes, now: () => new Date(), newId }))
  app.route(TELEGRAM_PATH, telegramRoutes({ db, now: () => new Date(), store, send, appLanguage }))
  // The day's context the sizing reads (CTX-1): mounted whether the loop runs or not — the calculator sizes by it too.
  // «بررسی دوبارهٔ ساختار» (UX-10B) reads the watched account's bars: the login MetaTrader is on, never another broker's.
  app.route(DAY_CONTEXT_PATH, dayContextRoutes({ db, now: () => new Date(), newId, recheck: { db, bars: ohlc, sim: instance === 'SIM', watched: () => (on ? watchedOf(guard.status()) : null) } }))
  // «حال و هوا» (FIELD-1F): beside the context, by its rule for "today" — a journal read and write only.
  app.route(DAY_MOOD_PATH, dayMoodRoutes({ db, now: () => new Date(), newId }))
  app.route(ROUTINE_PATH, routineRoutes({ db, now: () => new Date(), newId })) // «آیین پیش‌بازار» (SMB7-C): the mood's day rule
  // Which days are news days (WRAP-2): the calendar file read, whether the loop runs or not.
  app.route(NEWS_DAYS_PATH, newsDayRoutes({ db, calendar }))
  // «گفت‌وگو» (AI-1A): beside the guard, whose status says whether a position is open; the key read from `secrets/` per call.
  const guardStatus = () => (on ? guard.status() : { state: 'off' as const })
  // The morning card (AI-1B) and the evening draft (AI-1C): each button and its pass share one lock and one set of notes.
  const ai = {
    db, now: () => new Date(), newId, keys: createAiKeyStore(secretsRoot), client: createClaudeClient(), status: guardStatus, sim: instance === 'SIM', calendar,
    bars, afterWrite, busy: new Set<string>(), notes: new Map<string, MorningRefusal>(), eveningNotes: new Map<string, EveningRefusal>(),
  }
  app.route(AI_PATH, aiRoutes(ai))
  const morning = createMorningPass(ai)
  const evening = createEveningPass(ai)
  // «یادآور» on a #note (FIELD-1C): rung by the same loop, sent through the same Telegram store and request.
  const reminders = createReminderPass({ db, store, send, appLanguage, origin, now: () => new Date() })
  // Open plans close by themselves (UX-11 item 14, D-1030) — the rule that replaced the morning sweep; off in test runs.
  // Its holds' routes in every run: a plan in front of him, a plan he placed by hand (UX-11A2, D-1037).
  const lapse = mountPlanLapse({ app, db, env, newId, dealtOf: executor.dealtOf })
  // Each pass is its own try: one that throws is reported, and the others and the guard's tick still run. Named, so a
  // start can say which jobs its loop armed (VERIFY-3b, D-958) — the tick itself is as it was.
  const watched = (): Watched | null => watchedOf(guardStatus())
  const passes: readonly (readonly [string, () => void])[] = [
    ['reminders', () => reminders.tick(new Date())], ...(lapse === null ? [] : [['plan-lapse', () => lapse.tick(new Date())] as const]), ['executor', () => executor.pass.tick()],
    ['ai-morning', () => { morning.tick(new Date()) }], ['ai-evening', () => { evening.tick(new Date()) }],
    ['signals', () => { signals.tick(new Date(), watched()) }], ['conditions', () => { conditions.tick(new Date(), watched()) }],
    ['breakouts', () => { breakouts.tick(new Date(), watched()) }], ['outcomes', () => { outcomes.tick(new Date(), watched()) }],
    ['edge-health', () => { edge.tick(new Date(), watched()) }], ['signal-outcomes', () => { outcomeDays.tick(new Date(), watched()) }], ['tips', () => { tips.tick(new Date(), watched()) }], ['prep', () => { prep.tick() }],
    ['plan-lines', () => { planLines.tick(new Date()) }],
    ...extraPasses.map((pass, at) => [`sim-pass-${String(at + 1)}`, () => { pass.tick(new Date(), watched()) }] as const),
  ]
  // DESK-NOTIFY-1 part B (D-1098): a #trade the tick wrote from a plan's fill is heard — read after the guard, whatever it did.
  const fills = createFillVoice({ freshPlanTrades: (sinceMs) => listFreshPlanTrades(db, sinceMs), soundOn: (accountId) => getVoices(db, accountId).fill_sound === 1, door: { say: (request) => { door.say(request) } }, language: () => appLanguage.read(), startedAtMs: hostNowMs() })
  // ORDER-END-1 part 2 (D-1138): an order that ended unfilled, told after the executor's pass has written — reads only, never on the order path.
  const ends = createOrderEndVoice({ freshOrderEnds: (sinceMs) => listFreshOrderEnds(db, sinceMs), soundOn: (accountId) => getVoices(db, accountId).order_end_sound === 1, door: { say: (request) => { door.say(request) } }, language: () => appLanguage.read(), startedAtMs: hostNowMs() })
  startLoop({ tick: loopTick({ passes, guard, on, after: [() => { fills.afterGuard(new Date()) }, () => { ends.afterGuard(new Date()) }], report: console.error }) })
  return { guard: on, passes: [...passes.map(([name]) => name), ...(on ? ['guard'] : [])] }
}

/**
 * **What `mountLiveGuard` armed** (VERIFY-3b, D-958): the one loop's passes by name — `guard` among them when it ticks — and
 * whether the guard is on, which the start-up lines print. A journal is handed to the shell only with this (`start/`).
 */
export interface LoopArmed {
  readonly guard: boolean
  readonly passes: readonly string[]
}

/**
 * The status the day view reads, with when the shadow pass and the condition engine last kept something (SIG-A, S4): it
 * re-reads when either moves.
 */
function withPassStamps(status: GuardStatus, signalsAt: string | null, conditionsAt: string | null, breakoutsAt: string | null): GuardStatus {
  return status.state === 'watching' ? { ...status, signals_at: signalsAt, conditions_at: conditionsAt, breakouts_at: breakoutsAt } : status
}

/** The later of two instants, either may be missing — BRK-1's fill, BRK-2's stamp and the player's writes share `breakouts_at`. */
function laterOf(one: string | null, other: string | null): string | null {
  if (one === null || other === null) return one ?? other
  return Date.parse(one) >= Date.parse(other) ? one : other
}
