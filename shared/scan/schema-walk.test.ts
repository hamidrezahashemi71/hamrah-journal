import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { LivePositionSchema } from '../schemas/live.ts'
import { LegIndexSchema, PyramidIdSchema } from '../schemas/pyramid-facts.ts'
import { LiveStateSchema } from './schema.ts'

/**
 * **No rule of the file is narrower than the journal's own for the same fact** (the live check of 2026-12-16, D-1203). The
 * writer refuses the whole file for one fact outside the contract — a pyramid's `DEAL:` id blacked out a day — so this walks
 * every leaf of the LIVE state (the status that carries every part; the others reuse its rules) and asks its rule to take
 * what the journal itself may hold: each row names the journal's rule and its extremes, as the composer writes them.
 * A leaf no row claims fails, and so does one two rows claim: a new field is compared before it ships. Enums, constants
 * and booleans are the journal's own lists and are not walked. It asks what a field accepts, never which fields exist —
 * §6's allow-list is `schema.test.ts`'s and is not touched.
 * Red-proofs, against this file alone: a price of twelve digits; a percent of three; the 1–120 event name.
 */
const MAX = Number.MAX_SAFE_INTEGER
/** The largest scaled figure the journal holds, at two decimals — lots, a percent, an R multiple, money. */
const HUNDREDTHS = '90071992547409.91'

type Row = { readonly paths: RegExp; readonly journal: string; readonly holds: readonly (string | number)[] }
const ROWS: readonly Row[] = [
  { paths: /(^|\.)(at|since|until|[a-z_]+_at)$/, journal: 'an instant the journal stores, at his offset', holds: ['2026-12-09T13:42:05+03:30', '1970-01-01T00:00:00+00:00', '9999-12-31T23:59:59-12:00'] },
  { paths: /_broker$/, journal: 'a broker time, to MetaTrader’s last (3000-12-31)', holds: ['2026-12-09 12:12:05', '1970-01-01 00:00:00', '3000-12-31 23:59:59'] },
  { paths: /^clock\.(broker|local)_offset_minutes$/, journal: 'an offset: any integer', holds: [-MAX, -720, 0, 840, MAX] },
  { paths: /^clock\.broker_day$/, journal: 'LocalDaySchema', holds: ['2026-12-16', '2028-02-29'] },
  { paths: /^account\.login$/, journal: 'a MetaTrader login: a positive integer', holds: [1, MAX] },
  { paths: /(^|\.)currency$/, journal: 'CurrencySchema', holds: ['USD', 'EUR'] },
  {
    paths: /^(account\.(balance|equity)|risk\.(budget|used|open_risk|left|day_pnl|balance_at_day_start|lock\.(trigger|level)|prop\.(daily|total)\.(limit|used|room)|size_ceiling\.money)|positions\[\]\.(profit|swap)|trades_today\[\]\.net)$/,
    journal: 'MinorAmountSchema: any safe integer, two decimals', holds: [`-${HUNDREDTHS}`, '-0.01', '0.00', HUNDREDTHS],
  },
  { paths: /^(symbol\.name|plans\[\]\.symbol|trades_today\[\]\.symbol)$/, journal: 'SymbolSchema', holds: ['XAUUSD', 'US500', 'EURUSD'] },
  { paths: /^symbol\.digits$/, journal: 'a price scale’s decimals: 0–8', holds: [0, 8] },
  { paths: /^symbol\.price_scale$/, journal: 'PriceScaleSchema: 1 to 10^8', holds: [1, 100_000_000] },
  {
    paths: /^(?!risk\.).*\.(bid|ask|open|high|low|close|entry|stop|target|target2|avg_exit|structural_cancel|level|cancel_price|price)$/,
    journal: 'ScaledPriceSchema (any positive safe integer) at any PriceScaleSchema', holds: ['9007199254740991', '90071992.54740991', '0.00000001', '3681.42'],
  },
  { paths: /^(bars\.rows|day\.live_orders|risk\.trades\.(n|max)|risk\.size_ceiling\.day_losses)$/, journal: 'a count', holds: [0, MAX] },
  { paths: /^bars\.file$/, journal: 'bars_<a login>_<a SymbolSchema>.csv', holds: ['bars_9007199254740991_XAUUSD.csv', 'bars_1_US500.csv'] },
  { paths: /(^|\.)(ref|plan_ref|trade_ref)$/, journal: 'CardRefSchema', holds: ['T-NPDHD', 'P-9QH3M'] },
  { paths: /\.lots$/, journal: 'VolumeLotsSchema: any positive safe integer, in hundredths', holds: ['0.01', HUNDREDTHS] },
  { paths: /\.risk_pct$/, journal: 'RiskPctBpSchema: any safe integer from zero, in basis points', holds: ['0.00', HUNDREDTHS] },
  { paths: /\.(ticket|order_ticket)$/, journal: 'TicketSchema', holds: ['POSITION:1234567890', 'ORDER:9007199254740991'] },
  { paths: /^positions\[\]\.symbol$/, journal: 'LivePositionSchema.symbol: 1–32 characters', holds: ['DAX 40', 'GOLD€', 'xauusd.m', 'x'.repeat(32)] },
  { paths: /\.play\.(name|version)$/, journal: 'SetupNameSchema / SetupVersionSchema, the journal’s own', holds: ['Pullback'] },
  { paths: /\.(r|mfe_r|mae_r)$/, journal: 'hundredths of R: any safe integer', holds: [`-${HUNDREDTHS}`, '0.00', HUNDREDTHS] },
  { paths: /^risk\.size_ceiling\.(pct|week_r)$/, journal: 'hundredths, signed: any safe integer', holds: [`-${HUNDREDTHS}`, '-0.08', '0.00', HUNDREDTHS] },
  { paths: /\.pyramid$/, journal: 'PyramidIdSchema', holds: ['DEAL:369964692', 'DEAL:1', `DEAL:${'9'.repeat(20)}`] },
  { paths: /\.leg$/, journal: 'LegIndexSchema: 1–99', holds: [1, 99] },
  { paths: /^quote\.spread_points$/, journal: 'ask less bid: BrokerQuoteSchema has no order rule', holds: [-MAX, -3, 0, MAX] },
  { paths: /^news\.events\[\]\.name$/, journal: 'the calendar’s NAME: printable ASCII, 0–120', holds: ['', 'ISM Services PMI', '~'.repeat(120)] },
]

/** Every leaf that is not one of the journal's own lists, with its path (`format-doc.test.ts`'s walk). */
function leavesOf(schema: z.ZodType, prefix: string): [string, z.ZodType][] {
  let inner: z.ZodType = schema
  while (inner instanceof z.ZodNullable || inner instanceof z.ZodOptional) inner = inner.unwrap() as z.ZodType
  if (inner instanceof z.ZodObject) {
    return Object.entries(inner.shape as Record<string, z.ZodType>).flatMap(([key, child]) => leavesOf(child, prefix === '' ? key : `${prefix}.${key}`))
  }
  if (inner instanceof z.ZodArray) return leavesOf(inner.element as z.ZodType, `${prefix}[]`)
  if (inner instanceof z.ZodEnum || inner instanceof z.ZodLiteral || inner instanceof z.ZodBoolean || inner instanceof z.ZodNull) return []
  return [[prefix, inner]]
}

const LEAVES = leavesOf(LiveStateSchema, '')

describe('the state file’s rules against the journal’s own', () => {
  it('walks a leaf for every rule, and each leaf is claimed by exactly one row', () => {
    expect(LEAVES.length).toBeGreaterThan(100)
    for (const [path] of LEAVES) expect(ROWS.filter((row) => row.paths.test(path)).map((row) => row.journal), path).toHaveLength(1)
    for (const row of ROWS) expect(LEAVES.some(([path]) => row.paths.test(path)), row.journal).toBe(true)
  })

  it('takes every extreme the journal may hold for the same fact', () => {
    for (const [path, leaf] of LEAVES) {
      const row = ROWS.find((one) => one.paths.test(path))
      for (const value of row?.holds ?? []) expect(leaf.safeParse(value).success, `${path} ← ${JSON.stringify(value)}`).toBe(true)
    }
  })

  it('reuses the journal’s own rule object where the journal has one', () => {
    const shape = LiveStateSchema.shape
    expect(shape.trades_today.element.shape.pyramid.unwrap()).toBe(PyramidIdSchema)
    expect(shape.trades_today.element.shape.leg.unwrap()).toBe(LegIndexSchema)
    expect(shape.positions.element.shape.symbol).toBe(LivePositionSchema.shape.symbol)
  })
})
