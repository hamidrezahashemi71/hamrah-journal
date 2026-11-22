import { Hono, type Context } from 'hono'

import { fillComparisonFor, mayConfirmFromFill } from '../../shared/fill-confirms-instrument.ts'
import { mayConfirm, specComparisonFor, type SpecComparison } from '../../shared/instrument-spec.ts'
import { InstrumentFillSchema } from '../../shared/schemas/instrument-fill.ts'
import type { SpecReading } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import * as instruments from '../repository/instruments.ts'
import { NO_BARS, type BarsSource } from '../terminal/bars-source.ts'
import { NO_QUOTES, type QuoteSource } from '../terminal/quote-source.ts'
import { barsRangeRoutes } from './bars-range.ts'
import { quoteRoutes } from './quote.ts'
import { positionRoutes } from './position.ts'
import { NO_LIVE, type LiveSource } from '../terminal/live-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createInstrumentAuto, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { NO_STOP_FILES, type StopFileSource } from '../terminal/stop-files.ts'
import { DAY_SYNC_PATH, daySyncRoutes } from './day-sync.ts'
import { DEFINITIONS_PATH, definitionRoutes } from './instrument-define.ts'
import { MISSED_VERDICT_PATH, missedVerdictRoutes } from './missed-verdict.ts'
import { MISSING_SYNC_PATH, missingSyncRoutes } from './missing-sync.ts'
import { RECONCILIATION_PATH, reconciliationRoutes } from './reconciliation.ts'
import { SHIPPED_NEW_PLAN_ON_CHART, type NewPlanOnChart } from '../plan-chart/settings-store.ts'

/**
 * **Everything the journal reads from MetaTrader** (day 16, day 19).
 *
 * **Mounted by the start (`start/journal.ts`), not inside `createApp`** (D-241). No route built by `createApp` can reach the
 * connector, because none is given it: the journal's existing paths cannot depend on MetaTrader by
 * construction, not by care. (`app.ts` is also at its line ceiling, D-141.) The typed client is built from
 * this sub-app's own type, so D-007 still holds for it.
 *
 * `connector_url` is the resolved address, for the same reason `/api/health` reports resolved paths: a test
 * run can assert which connector it was pointed at, rather than believe it (§7's banner).
 *
 * ## This sub-app is no longer GET-only, and what still holds (day 19)
 *
 * `POST /instruments/:symbol/confirm` is the first non-GET here. **Nothing about the MetaTrader side
 * changed:** the connector answers GET and nothing else, its own guard refuses a write handler (R6), and
 * this route sends it a GET like every other. What the POST writes is a row in the **journal's** database.
 *
 * It lives here rather than in `app.ts` because deciding whether the write is permitted requires reading
 * the terminal, and D-241's property is precisely that `createApp` cannot do that. The dependency stays
 * one-way: the MetaTrader sub-app may read the journal; no journal route may reach MetaTrader.
 */

export interface InstrumentReading {
  readonly instrument: Instrument
  readonly reading: SpecReading
  /** Null unless the specification was read — there is nothing to compare against otherwise. */
  readonly comparison: SpecComparison | null
  /** How many live cards show a money-at-risk figure computed from this row. Counted, not estimated. */
  readonly cards_priced_by_it: number
}

async function compare(source: TerminalSource, db: Db, instrument: Instrument, signal?: AbortSignal): Promise<InstrumentReading> {
  const cards_priced_by_it = instruments.countCardsPricedBy(db, instrument.account_id, instrument.symbol)
  const reading = await source.readSpecification(instrument.symbol, signal)
  if (reading.state !== 'present') return { instrument, reading, comparison: null, cards_priced_by_it }

  /**
   * **The answer must be about the symbol that was asked about** (`data-integrity-reviewer`, day 19).
   *
   * An earlier cut looked the journal row up again by the broker's echoed string and compared against
   * *that*, while the confirm route wrote to the row it had asked about. The two are the same string
   * today — `symbol_info` is exact-match and there is one row — but neither fact was enforced, and the
   * consequence of them parting is precise: the verdict would be computed from one row's figures and
   * `confirmed_login` stamped onto another's, so the row would carry a login that never vouched for it.
   * Since that record exists purely to be trusted by a later reader, a wrong one is worse than none.
   *
   * So the comparison uses the row we already hold, and a disagreeing echo is a **connector defect**
   * rather than a missing instrument: we asked about a symbol the journal certainly has, so "the journal
   * does not have it" cannot be the right answer. D-252's rule is untouched — nothing is matched by
   * prefix, suffix or near-miss; this refuses a mismatch instead of resolving one.
   */
  if (reading.spec.symbol !== instrument.symbol) {
    const detail = `asked about ${instrument.symbol} and the connector answered about ${reading.spec.symbol}`
    return { instrument, reading: { state: 'unreadable', detail }, comparison: null, cards_priced_by_it }
  }

  return { instrument, reading, comparison: specComparisonFor(reading.spec, instrument), cards_priced_by_it }
}

/**
 * **One ending for both confirmations** (D-272).
 *
 * `already-proved-by-a-fill` is a **409 carrying the fill**, not a bare failure: the screen has to be able
 * to name the execution that already vouches for the figures, in his own language. It is the same rule as
 * every other refusal here — say which two things disagree, and what he can do about it.
 */
function answer(c: Context, confirmation: instruments.Confirmation) {
  if (confirmation.ok) return c.json(confirmation.instrument)
  if (confirmation.reason === 'unknown-instrument') return c.json({ error: 'not found' } as const, 404)

  return c.json(
    { error: 'a real fill already proves this instrument, and evidence is not replaced', fill: confirmation.fill },
    409,
  )
}

/** `now` is injected for the same reason `createApp` injects it: a test pins the instant it writes. */
export function terminalRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date(), stops: StopFileSource = NO_STOP_FILES, bars: BarsSource = NO_BARS, quotes: QuoteSource = NO_QUOTES, live: LiveSource = NO_LIVE, auto: InstrumentAuto = createInstrumentAuto({ db, terminal: source }), newPlanOnChart: NewPlanOnChart = SHIPPED_NEW_PLAN_ON_CHART) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    /** The day sync's preview and apply (23A-2) — its own file, on this sub-app for D-241's reason above. */
    .route(DAY_SYNC_PATH, daySyncRoutes(source, db, now, stops, bars, auto, newPlanOnChart))
    /** "Sync what's missing" (23B-2): the same apply over every day since the account opened. */
    .route(MISSING_SYNC_PATH, missingSyncRoutes(source, db, now, bars, newPlanOnChart))
    /** The reconciliation badge (23B-2): the journal's balance against MetaTrader's, and why they differ. */
    .route(RECONCILIATION_PATH, reconciliationRoutes(source, db, now))

    /** An account's own definition of a symbol, read from its terminal and written once (INSTR-1) — its own file. */
    .route(DEFINITIONS_PATH, definitionRoutes(source, db, now))

    /** MetaTrader's Bid and Ask beside a price typed in the calculator (PLAN-1) — read, judged, written nowhere. */
    .route('/quote', quoteRoutes(quotes, db, now))
    .route('/range', barsRangeRoutes(bars, db)) // a symbol's M1 high and low between two minutes, for a form's line (D-1077)

    /** One open position — its stop now, the volume still open, its swap — for its #trade card's live lines (FIELD-1B). Written nowhere. */
    .route('/position', positionRoutes(live, db))
    .route(MISSED_VERDICT_PATH, missedVerdictRoutes(bars, db, now)) // what a missed plan would have done (GREEN-3 B)

    .get('/', async (c) => {
      const reading = await source.read(c.req.raw.signal)
      return c.json({ connector_url: source.url, reading })
    })

    /**
     * What the terminal says about each instrument of **the account it is logged in to**, beside that account's own
     * row (0027: a definition is one account's). One request per instrument, and a loop is honest about what it costs.
     * `account` is null when the terminal cannot be read or its login is linked to no journal account — then there
     * is no definition to compare, and nothing is listed rather than another account's shown.
     */
    .get('/instruments', async (c) => {
      const account = await terminalAccount(source, db, c.req.raw.signal)
      const rows = account === null ? [] : instruments.listInstruments(db, account.id)
      const read = await Promise.all(rows.map((row) => compare(source, db, row, c.req.raw.signal)))
      return c.json({ connector_url: source.url, account: account === null ? null : { id: account.id, name: account.name }, instruments: read })
    })

    /**
     * **Record that a row's figures are the broker's. The server decides, never the client.**
     *
     * It re-reads the terminal and re-computes the verdict here rather than trusting anything sent to it.
     * The client cannot be the authority for this: the screen that offers the button computed its verdict
     * from a read that is already seconds old, and the figure at stake multiplies the money at risk on
     * every card in the journal. A stale `confirmable` must not become a write.
     *
     * 409 with the comparison when it may not be confirmed — the refusal is the answer, and the screen
     * shows it rather than a bare failure.
     */
    .post('/instruments/:symbol/confirm', async (c) => {
      const symbol = c.req.param('symbol')
      const account = await terminalAccount(source, db, c.req.raw.signal)
      const instrument = account === null ? null : instruments.getInstrument(db, account.id, symbol)
      if (instrument === null) return c.json({ error: 'not found' } as const, 404)

      const checked = await compare(source, db, instrument, c.req.raw.signal)
      if (checked.reading.state !== 'present' || checked.comparison === null || !mayConfirm(checked.comparison)) {
        return c.json({ error: 'the terminal does not confirm this instrument', checked }, 409)
      }

      // The login comes from the reading that was just judged, never from a second call: the row
      // must name the terminal these figures were actually compared against (migration 0010).
      // …and it must be the login this definition's account is linked to: the read above and this one are two calls.
      if (checked.reading.spec.account_login !== account?.mt5_account_number) return c.json({ error: 'the terminal changed login while it was being read' } as const, 409)
      return answer(c, instruments.confirmFromMt5(db, instrument.account_id, symbol, checked.reading.spec.account_login, stamp()))
    })

    /**
     * **Record that a real fill proved the row's figures** (day 20). The second confirmation, and the
     * only one reachable on his broker.
     *
     * **It never reads `/symbol`.** The specification comparison refuses on his terminal and goes on
     * refusing — its tick pair derives 1000 where its contract size derives 10000 (D-259) — so making
     * this route depend on that reading would make it unreachable for the one broker it was built for.
     * A fill is different evidence: the broker describing itself is what contradicts itself; the broker
     * paying out does not.
     *
     * **The login is asserted against the terminal, never believed.** The payload says which account
     * the fill happened on, and the row is about to record that claim permanently — so the route reads
     * `account_info()` and refuses unless the two agree. Taking the login from the body alone would
     * store a login that may never have seen the fill, which is the failure `confirmed_login` was
     * invented to prevent (D-260), in the column next to it.
     *
     * 409 with the arithmetic when the fill does not prove the figure: he should see $5.26 beside the
     * $0.53 his broker's tick value implies, not a bare refusal.
     */
    .post('/instruments/:symbol/confirm-fill', async (c) => {
      const symbol = c.req.param('symbol')
      const body: unknown = await c.req.json().catch(() => null)
      const parsed = InstrumentFillSchema.safeParse(body)
      if (!parsed.success) {
        return c.json({ error: 'this is not a fill the journal can read', detail: parsed.error.issues }, 400)
      }
      const fill = parsed.data

      const reading = await source.read(c.req.raw.signal)
      if (reading.state !== 'present') {
        return c.json({ error: 'the terminal cannot confirm whose fill this is', reading }, 409)
      }
      if (reading.snapshot.account.number !== fill.login) {
        return c.json(
          {
            error: 'the terminal is logged in to another account',
            terminal_login: reading.snapshot.account.number,
            claimed_login: fill.login,
          },
          409,
        )
      }
      // The definition is the account's that this terminal is logged in to (0027) — found from the same read.
      const account = accountBoundTo(db, reading.snapshot.account.number)
      const instrument = account === null ? null : instruments.getInstrument(db, account.id, symbol)
      if (instrument === null) return c.json({ error: 'not found' } as const, 404)

      const comparison = fillComparisonFor(instrument, fill)
      if (!mayConfirmFromFill(comparison)) {
        return c.json({ error: 'this fill does not prove the journal’s figure', comparison }, 409)
      }

      return answer(c, instruments.confirmFromFill(db, instrument.account_id, symbol, fill, stamp()))
    })
}

/** The journal account the terminal is logged in to, or null: unread, or a login no account is linked to. */
async function terminalAccount(source: TerminalSource, db: Db, signal?: AbortSignal) {
  const reading = await source.read(signal)
  return reading.state === 'present' ? accountBoundTo(db, reading.snapshot.account.number) : null
}

export const TERMINAL_PATH = '/api/terminal'

/** How the start mounts it (`start/journal.ts`); the integration test mounts it the same way. Answers the one pass the guard shares (D-831). */
export function mountTerminal(app: Hono, source: TerminalSource, db: Db, now?: () => Date, stops?: StopFileSource, bars?: BarsSource, quotes?: QuoteSource, live?: LiveSource, newPlanOnChart?: NewPlanOnChart): InstrumentAuto {
  const auto = createInstrumentAuto({ db, terminal: source }) // TERM-1: day sync, the checklist and the tick share one memo
  app.route(TERMINAL_PATH, terminalRoutes(source, db, now, stops, bars, quotes, live, auto, newPlanOnChart))
  return auto
}

export type TerminalAppType = ReturnType<typeof terminalRoutes>
