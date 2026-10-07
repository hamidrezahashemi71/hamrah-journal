import { describe, expect, it } from 'vitest'

import { connectorViolations, MT5_CLIENT_FILE, type GuardRule } from './connector-guard.ts'

/**
 * **Each rule, seen to fire — and seen not to fire on its near-misses** (D-236).
 *
 * The tree scan in `read-only-connector.test.ts` was proven red four times against real files; these keep
 * every rule's reason proven on every run, so a rule that silently stops matching fails here first.
 */

const SOME_FILE = 'connector/src/hamrah_journal_connector/server.py'

const rulesIn = (source: string, path: string = SOME_FILE): GuardRule[] =>
  [...new Set(connectorViolations(path, source).map((violation) => violation.rule))].sort()

describe('R1 — the order surface', () => {
  it.each([
    'mt5.order_send(request)',
    'mt5.order_check(request)',
    'mt5.order_calc_margin(a, b, c, d)',
    'mt5.order_calc_profit(a, b, c, d, e)',
    'action = mt5.TRADE_ACTION_DEAL',
    'from somewhere import order_send',
    'ｏrder_send()',
  ])('flags %s', (source) => {
    expect(rulesIn(source)).toContain('R1')
  })
})

describe('R2 — the allow-list', () => {
  it.each([
    'mt5.symbol_select("X", True)',
    'mt5.login(1)',
    'mt5.copy_rates_range()',
    /**
     * **The history functions that stay refused** (day 21, narrowed again on 21C). `history_deals_get`
     * moved out of this list when the `#trade` fill came to read deals, and `history_orders_get`
     * followed on 21C when the fill came to read the stop and target the opening order carried — each
     * an inventory change, not a behavioural one. **These two are what keeps that a *narrowing* rather
     * than "history is allowed now"**: both answer counts nothing in this app asks for, and a count is
     * exactly the shape that tempts a caller to loop over what it counted.
     */
    'mt5.history_deals_total(a, b)',
    'mt5.history_orders_total(a, b)',
  ])('flags %s', (source) => {
    expect(rulesIn(source)).toEqual(['R2'])
  })

  it('lets every allowed call through', () => {
    const source = [
      'mt5.initialize()', 'mt5.shutdown()', 'mt5.terminal_info()', 'mt5.account_info()',
      'mt5.last_error()', 'mt5.orders_get()', 'mt5.positions_get()', 'mt5.symbol_info("XAUUSD")',
      'mt5.history_deals_get(unix_from, unix_to)',
      'mt5.history_orders_get(unix_from, unix_to)',
    ].join('\n')
    expect(rulesIn(source)).toEqual([])
  })

  /**
   * **The guard allows calls, not fields** (D-237) — so every name a deal carries had to be checked by
   * hand, as an attribute *and* as a wire key, before `normalize_deal` was written. Day 16 learned this
   * the hard way: `login` names an MT5 function, and R5 refuses a string spelling one.
   *
   * `order` is the name worth looking at twice. R1 fires on `order_send`, `order_check` and
   * `order_calc*`, and R5 on a string holding `order_`; a bare `order` is neither, and it is what the
   * deal calls the order that produced it (`position_id` is the other). Kept as a test rather than as a
   * sentence, because the thing that would break it is someone widening R1 to `order*`.
   */
  it('lets every field of a deal through, by attribute and as a wire key', () => {
    const attributes = [
      'x = (d.ticket, d.order, d.time, d.time_msc, d.type, d.entry, d.magic,',
      '     d.position_id, d.reason, d.volume, d.price, d.commission, d.swap,',
      '     d.profit, d.fee, d.symbol, d.comment, d.external_id)',
    ].join('\n')
    const wireKeys = [
      'row = {"ticket": 1, "order": 2, "position_id": 3, "deal_type": 4, "entry": 5,',
      '       "commission_minor": 6, "swap_minor": 7, "profit_minor": 8, "fee_minor": 9,',
      '       "broker_time_unix": 10, "quote_time": 11}',
    ].join('\n')
    const enums = 'DEAL_TYPES = {0: "BUY", 1: "SELL", 2: "BALANCE"}\nDEAL_ENTRIES = {0: "IN", 1: "OUT"}'

    expect(rulesIn(attributes)).toEqual([])
    expect(rulesIn(wireKeys)).toEqual([])
    expect(rulesIn(enums)).toEqual([])
  })

  /**
   * **The same measurement, for the order the deal was opened by** (21C) — taken before
   * `history_orders_get` was added above, not after, which is D-283's own lesson about a guard cited as
   * existing before it did.
   *
   * Every field of MetaTrader's `TradeOrder` is here, including the five that look most likely to trip
   * something: `type` and `state` are plain words, `reason` and `comment` carry no function name, and
   * `position_by_id` is not `order_`-anything. `sl` and `tp` are the two the fill is actually after.
   */
  it('lets every field of a history order through, by attribute and as a wire key', () => {
    const attributes = [
      'x = (o.ticket, o.time_setup, o.time_setup_msc, o.time_done, o.time_done_msc,',
      '     o.time_expiration, o.type, o.type_time, o.type_filling, o.state, o.magic,',
      '     o.position_id, o.position_by_id, o.reason, o.volume_initial, o.volume_current,',
      '     o.price_open, o.sl, o.tp, o.price_current, o.price_stoplimit, o.symbol,',
      '     o.comment, o.external_id)',
    ].join('\n')
    const wireKeys = 'row = {"order": 1, "stop_scaled": 2, "target_scaled": 3, "sl": 4, "tp": 5}'

    expect(rulesIn(attributes)).toEqual([])
    expect(rulesIn(wireKeys)).toEqual([])
  })
})

describe('R3 — one import, one alias, one file', () => {
  it('allows the import in the client file', () => {
    expect(rulesIn('import MetaTrader5 as mt5\nmt5.initialize()', MT5_CLIENT_FILE)).toEqual([])
  })

  it.each([
    ['the import anywhere else', 'import MetaTrader5 as mt5', SOME_FILE],
    ['another alias', 'import MetaTrader5 as m', MT5_CLIENT_FILE],
    ['a from-import', 'from MetaTrader5 import orders_get', MT5_CLIENT_FILE],
    ['the alias escaping into a variable', 'terminal = mt5', MT5_CLIENT_FILE],
    ['the alias passed along', 'run(mt5)', MT5_CLIENT_FILE],
    ['the alias re-imported', 'from .mt5_client import mt5', SOME_FILE],
  ])('flags %s', (_label, source, path) => {
    expect(rulesIn(source, path)).toContain('R3')
  })
})

describe('R4 — names resolved at runtime', () => {
  it.each([
    'getattr(mt5, name)(request)',
    '__import__(name)',
    'import importlib',
    'eval(text)',
    'exec(text)',
    'setattr(obj, name, value)',
    'code = compile(text, "x", "exec")',
    'globals()[name]',
    'vars(module)[name]',
    'module.__dict__[name]',
    'object.__getattribute__(module, name)',
    '__builtins__',
    'from operator import attrgetter',
    'from operator import methodcaller',
    'import ctypes',
    'os.system(command)',
    'os.popen(command)',
    'sys.modules[name]',
    'import subprocess',
    'f"{getattr(mt5, name)()}"',
  ])('flags %s', (source) => {
    expect(rulesIn(source)).toContain('R4')
  })

  it('lets terminal_process.py, and only it, use subprocess', () => {
    const path = 'connector/src/hamrah_journal_connector/terminal_process.py'
    expect(rulesIn('import subprocess\nsubprocess.run(["tasklist"])', path)).toEqual([])
  })
})

describe('R5 — names built from strings', () => {
  it.each([
    'name = "order_" + "send"',
    'name = "order" "_send"',
    `name = f"order_{kind}"`,
    'name = "ORDER_SEND"',
    'name = "symbol_select"',
    'name = "getattr"',
    'name = "MetaTrader5"',
    'action = "TRADE_ACTION_DEAL"',
  ])('flags %s', (source) => {
    expect(rulesIn(source)).toContain('R5')
  })

  it('lets the fake installer name the package it replaces', () => {
    expect(rulesIn('sys.modules["MetaTrader5"] = fake', 'connector/tests/conftest.py')).toEqual([])
  })
})

describe('R6 — the HTTP server reads only', () => {
  it.each(['def do_POST(self):', 'def do_PUT(self):', 'def do_PATCH(self):', 'def do_DELETE(self):'])(
    'flags %s',
    (source) => {
      expect(rulesIn(`${source}\n    pass`)).toEqual(['R6'])
    },
  )
})

describe('near-misses — none of these is a violation', () => {
  it.each([
    ['a comment naming the order surface', '# order_send is never called here'],
    ['a docstring explaining the rule', '"""The connector reads orders and positions."""'],
    ['an allowed name as a string', 'route = "orders_get"'],
    ['a variable that merely starts with order', 'order_type = raw["type"]'],
    ['an attribute that merely starts with order', 'kind = self.order_type'],
    ['an ordinary method on something else', 'client.orders()'],
    ['a GET handler', 'def do_GET(self):\n    pass'],
    ['a message with a field', 'raise Error(f"ticket {ticket} has no symbol")'],
    ['a name containing mt5', 'from . import mt5_client'],
  ])('%s', (_label, source) => {
    expect(connectorViolations(SOME_FILE, source)).toEqual([])
  })
})

it('names the line and the reason', () => {
  expect(connectorViolations(SOME_FILE, 'x = 1\nmt5.order_send(r)')).toContainEqual({
    path: SOME_FILE,
    line: 2,
    rule: 'R1',
    reason: expect.stringContaining('order_send') as string,
  })
})
