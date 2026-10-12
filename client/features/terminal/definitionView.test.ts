import { describe, expect, it } from 'vitest'

import { definitionBefore0027, DEFINITIONS_BEFORE_0027 } from '../../../shared/definitions-before-0027.ts'
import type { BrokerSpec } from '../../../shared/schemas/instrument-spec.ts'
import type { DefinitionAnswer } from '../../../server/http/instrument-define.ts'
import { definitionView } from './definitionView.ts'

/**
 * **What the "define this symbol" question shows, from each answer the server can give** (INSTR-1).
 *
 * The worked case is the one the session exists for: FeneFX-96938 quotes XAUUSD to three decimals where Alpari
 * quotes two, so the definition read from its terminal carries scale 1000.
 *
 * Red-proofs, each run against this file alone: `picked` read from the contract size whichever figure was stored;
 * `maxLot` taken from `min_lot`; a standing row offered again — each turned a case below red.
 */
const FENEFX: BrokerSpec = {
  symbol: 'XAUUSD',
  price_scale: 1000,
  value_per_unit_minor: 10_000,
  contract_value_per_unit_minor: 10_000,
  lot_step: 1,
  min_lot: 1,
  max_lot: 5000,
  currency_profit: 'USD',
  account_currency: 'USD',
  account_login: 96_938,
  server: 'FeneFX-Server',
  tick_value_symmetric: true,
}
const ACCOUNT = { id: 'fenefx', name: 'FeneFX 100k' }
const FIGURES = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

function answer(overrides: Partial<DefinitionAnswer> = {}): DefinitionAnswer {
  return {
    connector_url: 'http://127.0.0.1:18813',
    symbol: 'XAUUSD',
    account: ACCOUNT,
    reading: { state: 'present', spec: FENEFX },
    standing: null,
    definition: { state: 'from-terminal', figures: FIGURES },
    ...overrides,
  }
}

describe('definitionView', () => {
  it('offers what would be stored: three decimals at scale 1000, the broker’s volumes, its server and login', () => {
    expect(definitionView(answer())).toEqual({
      state: 'offer',
      facts: {
        symbol: 'XAUUSD', account: 'FeneFX 100k', priceScale: 1000, decimals: 3, valueMinor: 10_000, derivations: null,
        lotStep: 1, minLot: 1, maxLot: 5000, server: 'FeneFX-Server', login: 96_938, currency: 'USD',
      },
    })
  })

  it('shows both derivations when they differ, and which one the closed deal proved, by its ticket', () => {
    // Alpari's own contradiction (D-259): the tick pair derives 1000 where the contract size derives 10000.
    const spec = { ...FENEFX, value_per_unit_minor: 1000 }
    const fill = { login: 96_938, ticket: 'POSITION:385735537' as const, open_price_scaled: 4_146_740, close_price_scaled: 4_152_000, volume_lots_hundredths: 1, profit_minor: 526 }
    const view = definitionView(answer({ reading: { state: 'present', spec }, definition: { state: 'proved-by-deal', figures: FIGURES, fill, rejected: 1000 } }))
    expect(view).toMatchObject({
      state: 'offer',
      facts: { valueMinor: 10_000, derivations: { fromTickMinor: 1000, fromContractMinor: 10_000, picked: 'contract-size', ticket: 'POSITION:385735537' } },
    })

    const tick = definitionView(answer({ reading: { state: 'present', spec }, definition: { state: 'proved-by-deal', figures: { ...FIGURES, value_per_unit_minor: 1000 }, fill, rejected: 10_000 } }))
    expect(tick).toMatchObject({ facts: { valueMinor: 1000, derivations: { picked: 'tick-value' } } })
  })

  it('carries a refusal with its numbers, and the currency they are money in', () => {
    const refusals = [{ reason: 'needs-a-closed-deal' as const, fromTickValue: 1000, fromContractSize: 10_000 }]
    expect(definitionView(answer({ definition: { state: 'refused', refusals } }))).toEqual({ state: 'refused', refusals, currency: 'USD' })
  })

  it('says a definition already stands rather than offering a second', () => {
    const standing = { ...definitionBefore0027('fenefx', DEFINITIONS_BEFORE_0027[0], '2026-10-12T10:00:00+03:30') }
    // The figures the terminal would give are still in the answer; the row that stands wins.
    expect(definitionView(answer({ standing, definition: null }))).toEqual({ state: 'standing', account: 'FeneFX 100k', instrument: standing })
  })

  it('says the login is linked to no journal account, by its number', () => {
    expect(definitionView(answer({ account: null, definition: null }))).toEqual({ state: 'unlinked', login: 96_938 })
  })

  it('passes on a terminal that did not describe the symbol, unchanged', () => {
    const absent = { state: 'absent' as const, reason: 'connector' as const }
    expect(definitionView(answer({ account: null, definition: null, reading: absent }))).toEqual({ state: 'terminal', reading: absent })
    const refused = { state: 'refused' as const, detail: 'trade_tick_size is 0' }
    expect(definitionView(answer({ account: null, definition: null, reading: refused }))).toEqual({ state: 'terminal', reading: refused })
  })
})
