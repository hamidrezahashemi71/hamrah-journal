import { Hono } from 'hono'

import { closedFillsOf, definitionFrom, mayDefine, type Definition } from '../../shared/instrument-definition.ts'
import type { BrokerSpec, SpecReading } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { SymbolSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { historyWindowFor } from './deal-windows.ts'

/**
 * **An account's own definition of a symbol: read from its terminal, shown, and written once** (INSTR-1, D-481 …).
 *
 * `GET /:symbol` says what would be stored and why — or why nothing may be. `POST /:symbol` re-reads the terminal,
 * re-judges, and writes. The client is never the authority (the rule of `POST /instruments/:symbol/confirm`): what
 * he saw is seconds old, and the figure at stake prices every card the account will write on this symbol.
 *
 * **Whose definition it is, is never sent.** It is the journal account linked to the login that answered — taken from
 * the same `symbol_info` reading as the figures, so a definition cannot be written onto an account whose terminal
 * did not describe it. A terminal on a login no account is linked to defines nothing.
 *
 * **The deals are read only when they are needed** — when the terminal's two derivations of the multiplier differ
 * (D-259) and a closed deal of this login must settle it (`shared/instrument-definition.ts`). They are the account's
 * whole history, and must come from the same login as the specification or nothing is judged.
 */

export interface DefinitionAnswer {
  readonly connector_url: string | null
  readonly symbol: string
  /** The account the terminal is logged in to; null when it could not be read or its login is linked to none. */
  readonly account: { readonly id: string; readonly name: string } | null
  readonly reading: SpecReading
  /** What this account already holds for the symbol: a definition is written once, so this one stands. */
  readonly standing: Instrument | null
  /** What would be stored. Null when the terminal was not read, the account is unknown, or one already stands. */
  readonly definition: Definition | null
}

type Judged = DefinitionAnswer & { readonly spec: BrokerSpec | null }

export function definitionRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  async function judge(symbol: string, signal: AbortSignal): Promise<Judged> {
    const base = { connector_url: source.url, symbol, account: null, standing: null, definition: null, spec: null }
    const reading = await source.readSpecification(symbol, signal)
    if (reading.state !== 'present') return { ...base, reading }
    // The answer must be about the symbol asked about (`terminal.ts`'s rule, D-264): a different echo is a defect.
    if (reading.spec.symbol !== symbol) {
      return { ...base, reading: { state: 'unreadable', detail: `asked about ${symbol} and the connector answered about ${reading.spec.symbol}` } }
    }

    const { spec } = reading
    const account = accountBoundTo(db, spec.account_login)
    if (account === null) return { ...base, reading, spec }
    const named = { id: account.id, name: account.name }
    const standing = getInstrument(db, account.id, symbol)
    if (standing !== null) return { ...base, reading, spec, account: named, standing }

    const agrees = spec.value_per_unit_minor === spec.contract_value_per_unit_minor
    const fills = agrees ? [] : await closedFills(account.opened_on, spec, signal)
    return { ...base, reading, spec, account: named, definition: definitionFrom(spec, fills) }
  }

  /** Closed positions of the specification's own login and scale. A history that is not that login's proves nothing. */
  async function closedFills(openedOn: string, spec: BrokerSpec, signal: AbortSignal) {
    const window = historyWindowFor(openedOn, now())
    const history = await source.readHistory(window.from, window.to, signal)
    if (history.state !== 'present' || history.snapshot.account.number !== spec.account_login) return []
    return closedFillsOf(history.snapshot.deals.filter((deal) => deal.price_scale === spec.price_scale), spec.symbol, spec.account_login)
  }

  const answerOf = (judged: Judged): DefinitionAnswer => ({
    connector_url: judged.connector_url, symbol: judged.symbol, account: judged.account, reading: judged.reading, standing: judged.standing, definition: judged.definition,
  })

  return new Hono()
    .get('/:symbol', async (c) => {
      const symbol = SymbolSchema.safeParse(c.req.param('symbol'))
      if (!symbol.success) return c.json({ error: 'a symbol the journal can hold is 3 to 12 capital letters and digits' } as const, 400)
      return c.json(answerOf(await judge(symbol.data, c.req.raw.signal)))
    })

    .post('/:symbol', async (c) => {
      const symbol = SymbolSchema.safeParse(c.req.param('symbol'))
      if (!symbol.success) return c.json({ error: 'a symbol the journal can hold is 3 to 12 capital letters and digits' } as const, 400)
      const judged = await judge(symbol.data, c.req.raw.signal)
      const { spec, account, definition } = judged
      if (judged.standing !== null) return c.json({ error: 'this account already defines this symbol, and a definition is not replaced', answer: answerOf(judged) } as const, 409)
      if (spec === null || account === null || definition === null || !mayDefine(definition)) {
        return c.json({ error: 'the terminal does not define this symbol for an account of this journal', answer: answerOf(judged) } as const, 409)
      }

      const at = nowIsoWithOffset(now())
      const proved = definition.state === 'proved-by-deal' ? definition.fill : null
      const written = defineInstrument(db, {
        account_id: account.id,
        symbol: symbol.data,
        ...definition.figures,
        // What vouches for the multiplier: the terminal agreeing with itself, or the deal that paid it out (0010, 0011).
        value_source: proved === null ? 'MT5' : 'MANUAL',
        confirmed_login: proved === null ? spec.account_login : null,
        fill_login: proved?.login ?? null,
        fill_ticket: proved?.ticket ?? null,
        fill_open_price_scaled: proved?.open_price_scaled ?? null,
        fill_close_price_scaled: proved?.close_price_scaled ?? null,
        fill_volume_lots_hundredths: proved?.volume_lots_hundredths ?? null,
        fill_profit_minor: proved?.profit_minor ?? null,
        spec_server: spec.server,
        spec_login: spec.account_login,
        spec_contract_value_per_unit_minor: spec.contract_value_per_unit_minor,
        spec_tick_value_per_unit_minor: spec.value_per_unit_minor,
        max_lot: spec.max_lot,
        spec_read_at: at,
        created_at: at,
        updated_at: at,
      })
      // Two presses at once: the second finds the first's row, by the read inside `defineInstrument`.
      if (!written.ok) return c.json({ error: 'this account already defines this symbol, and a definition is not replaced', answer: { ...answerOf(judged), standing: written.instrument, definition: null } } as const, 409)
      return c.json(written.instrument, 201)
    })
}

export const DEFINITIONS_PATH = '/definitions'

export type DefinitionAppType = ReturnType<typeof definitionRoutes>
