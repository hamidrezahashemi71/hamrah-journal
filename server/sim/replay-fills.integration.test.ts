import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'
import { replayPython } from './replay-process.ts'

/**
 * **The fill engine, rule by rule** (HAMRAH_SIM_SPEC.md §6, SIM-F1…F6, D-745): `fills.py`'s `apply_bar` over a book,
 * one closed M1 bar at a time. Gold at two digits, $100 a unit a lot (`value_per_unit_minor` 10,000); prices in cents.
 * Each scenario places its orders, plays its bars and says what the book did: fills, exits and the money.
 */
interface Order { readonly side: 'BUY' | 'SELL'; readonly type: string; readonly price: number; readonly sl: number; readonly tp: number; readonly lots?: number; readonly expiry?: number; readonly setup?: number }
interface Bar { readonly time: number; readonly open: number; readonly high: number; readonly low: number; readonly close: number; readonly spread?: number | null }
interface Outcome {
  readonly happened: { kind: string; order: number; position: number; at: number }[]
  readonly deals: { entry: number; price: number; profit: number; reason: number; time: number }[]
  readonly pendings: number
  readonly positions: number
  readonly balance: number
}

const HARNESS = String.raw`
import json, sys
sys.path[:0] = [sys.argv[1]]
from hamrah_sim_replay.bar_file import Bar
from hamrah_sim_replay.book import Book
from hamrah_sim_replay.fills import apply_bar, expire_until
s = json.load(sys.stdin)
book = Book("XAUUSD", 2, 10000, 1_000_000)
for p in s.get("positions", []):
    book.market(p["side"] == "BUY", p.get("lots", 10), p["price"], p["sl"], p["tp"], p["opened"])
for n, o in enumerate(s["orders"]):
    book.place("req%05d" % n, o["side"] == "BUY", o["type"], o["price"], o["sl"], o["tp"], o.get("lots", 10), o.get("setup", 0), o.get("expiry", 2_000_000_000))
happened = []
for b in s["bars"]:
    bar = Bar(b["time"], b["open"], b["high"], b["low"], b["close"], b.get("spread"))
    happened += apply_bar(book, bar, b["spread"] if b.get("spread") is not None else s["fallback"], s["slippage"])
happened += expire_until(book, s.get("until", 0))
print(json.dumps({
    "happened": [{"kind": h.kind, "order": h.order, "position": h.position, "at": h.at} for h in happened],
    "deals": [{"entry": d.entry, "price": d.price, "profit": d.profit_minor, "reason": d.reason, "time": d.time} for d in book.deals],
    "pendings": len(book.pendings), "positions": len(book.positions), "balance": book.balance_minor,
}))
`

interface Opened { readonly side: 'BUY' | 'SELL'; readonly price: number; readonly sl: number; readonly tp: number; readonly opened: number }

function play(orders: readonly Order[], bars: readonly Bar[], options: { slippage?: number; fallback?: number; until?: number; positions?: readonly Opened[] } = {}): Outcome {
  const input = JSON.stringify({ orders, bars, slippage: options.slippage ?? 0, fallback: options.fallback ?? 20, until: options.until ?? 0, positions: options.positions ?? [] })
  const run = spawnSync(replayPython(), ['-I', '-c', HARNESS, join(ROOT, 'sim', 'replay')], { input, encoding: 'utf8', windowsHide: true })
  expect(run.stderr).toBe('')
  return JSON.parse(run.stdout) as Outcome
}

const M = 60
const bar = (n: number, open: number, high: number, low: number, close: number, spread: number | null = 20): Bar => ({ time: 1000 * M + n * M, open, high, low, close, spread })
const kinds = (outcome: Outcome): string[] => outcome.happened.map((one) => one.kind)

describe('pending orders fill on the side their price is quoted (SIM-F2, SIM-F3)', () => {
  it('BUY_LIMIT: when the ask’s low reaches it — the bid’s low plus the bar’s spread', () => {
    const order = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000 } as const
    expect(kinds(play([order], [bar(0, 402_100, 402_200, 401_990, 402_100)]))).toEqual([]) // ask low 402,010: not yet
    const filled = play([order], [bar(0, 402_100, 402_200, 401_980, 402_100)])
    expect(kinds(filled)).toEqual(['FILLED'])
    expect(filled.deals).toEqual([{ entry: 0, price: 402_000, profit: 0, reason: 3, time: 1000 * M }])
  })

  it('BUY_STOP: when the ask’s high reaches it', () => {
    const order = { side: 'BUY', type: 'BUY_STOP', price: 403_000, sl: 402_000, tp: 405_000 } as const
    expect(kinds(play([order], [bar(0, 402_900, 402_970, 402_800, 402_900)]))).toEqual([])
    expect(kinds(play([order], [bar(0, 402_900, 402_980, 402_800, 402_900)]))).toEqual(['FILLED'])
  })

  it('SELL_LIMIT on the bid’s high, SELL_STOP on the bid’s low — the spread is not added', () => {
    const limit = { side: 'SELL', type: 'SELL_LIMIT', price: 403_000, sl: 404_000, tp: 401_000 } as const
    expect(kinds(play([limit], [bar(0, 402_900, 402_990, 402_800, 402_900)]))).toEqual([])
    expect(kinds(play([limit], [bar(0, 402_900, 403_000, 402_800, 402_900)]))).toEqual(['FILLED'])
    const stop = { side: 'SELL', type: 'SELL_STOP', price: 402_000, sl: 403_000, tp: 400_000 } as const
    expect(kinds(play([stop], [bar(0, 402_100, 402_200, 402_010, 402_100)]))).toEqual([])
    expect(kinds(play([stop], [bar(0, 402_100, 402_200, 402_000, 402_100)]))).toEqual(['FILLED'])
  })

  it('a bar without a spread takes the configured constant (SIM-B4)', () => {
    const order = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000 } as const
    // The bid's low 4019.70: the ask's low is 4019.90 with 20 points, and 4020.10 — above the limit — with 40.
    expect(kinds(play([order], [bar(0, 402_100, 402_200, 401_970, 402_100, null)], { fallback: 20 }))).toEqual(['FILLED'])
    expect(kinds(play([order], [bar(0, 402_100, 402_200, 401_970, 402_100, null)], { fallback: 40 }))).toEqual([])
  })

  it('an order set up after a bar opened does not fill on that bar', () => {
    const order = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000, setup: 1000 * M + 1 } as const
    expect(kinds(play([order], [bar(0, 402_100, 402_200, 401_900, 402_100)]))).toEqual([])
  })
})

describe('exits by first touch, the stop first (SIM-F4)', () => {
  const buy = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000, lots: 10 } as const

  it('a BUY’s target on the bid’s high: +20.00 × 0.10 lot = +200.00 USD into the balance', () => {
    const out = play([buy], [bar(0, 402_100, 402_200, 401_900, 402_100), bar(1, 403_000, 404_000, 402_900, 403_900)])
    expect(kinds(out)).toEqual(['FILLED', 'CLOSED'])
    expect(out.deals[1]).toEqual({ entry: 1, price: 404_000, profit: 20_000, reason: 5, time: 1001 * M })
    expect(out.balance).toBe(1_020_000)
  })

  it('stop and target in one bar: the stop, −10.00 × 0.10 lot = −100.00 USD', () => {
    const out = play([buy], [bar(0, 402_100, 402_200, 401_900, 402_100), bar(1, 402_000, 404_500, 400_500, 403_000)])
    expect(out.deals[1]).toMatchObject({ price: 401_000, profit: -10_000, reason: 4 })
    expect(out.balance).toBe(990_000)
  })

  it('the bar it filled in: the stop counts, the target waits for the next bar (the worse of the two orders)', () => {
    const stopped = play([buy], [bar(0, 402_100, 402_200, 400_900, 401_000)])
    expect(kinds(stopped)).toEqual(['FILLED', 'CLOSED'])
    expect(stopped.deals[1]).toMatchObject({ price: 401_000, reason: 4 })
    const waits = play([buy], [bar(0, 402_100, 404_100, 401_900, 404_000)])
    expect(kinds(waits)).toEqual(['FILLED'])
    expect(waits.positions).toBe(1)
  })

  it('a trade opened by hand in the middle of a minute meets that minute’s bar — on its stop alone (data-integrity-reviewer, SIM-2b)', () => {
    for (const second of [0, 30]) {
      const opened = { side: 'BUY', price: 290_000, sl: 289_900, tp: 290_050, opened: 1000 * M + second } as const
      const out = play([], [bar(0, 290_000, 290_100, 289_800, 290_000)], { positions: [opened] })
      expect(out.deals.at(-1), `+${String(second)} s`).toMatchObject({ entry: 1, price: 289_900, reason: 4 })
    }
  })

  it('a SELL closes on the ask: its stop when the ask’s high reaches it', () => {
    const sell = { side: 'SELL', type: 'SELL_LIMIT', price: 403_000, sl: 404_000, tp: 401_000, lots: 10 } as const
    const out = play([sell], [bar(0, 402_900, 403_100, 402_800, 403_000), bar(1, 403_500, 403_980, 403_400, 403_900)])
    expect(out.positions).toBe(0)
    expect(out.deals[1]).toMatchObject({ price: 404_000, profit: -10_000, reason: 4 })
  })
})

describe('expiry and slippage (SIM-F5, SIM-F6)', () => {
  it('an order whose expiry passed before a bar opened is EXPIRED at its expiry, and never sees the bar', () => {
    const order = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000, expiry: 1000 * M } as const
    const out = play([order], [bar(0, 402_100, 402_200, 401_000, 402_100)])
    expect(out.happened).toEqual([{ kind: 'EXPIRED', order: 5_000_001, position: 0, at: 1000 * M }])
    expect(out.deals).toEqual([])
    const late = play([{ ...order, expiry: 1000 * M + 30 }], [], { until: 1000 * M + 30 })
    expect(kinds(late)).toEqual(['EXPIRED'])
  })

  it('slippage moves every fill and exit against the trader: a BUY in 3 points higher, out 3 points lower', () => {
    const buy = { side: 'BUY', type: 'BUY_LIMIT', price: 402_000, sl: 401_000, tp: 404_000, lots: 10 } as const
    const out = play([buy], [bar(0, 402_100, 402_200, 401_900, 402_100), bar(1, 403_000, 404_000, 402_900, 403_900)], { slippage: 3 })
    expect(out.deals.map((deal) => deal.price)).toEqual([402_003, 403_997])
    expect(out.deals[1]?.profit).toBe(19_940)
  })
})
