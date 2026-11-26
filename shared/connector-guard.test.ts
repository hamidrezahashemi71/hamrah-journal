import { describe, expect, it } from 'vitest'

import { connectorViolations, MT5_CLIENT_FILE, STOP_FILES_FILE, type GuardRule } from './connector-guard.ts'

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
    /**
     * **Every other way to a price stays refused** (EXIT-PRICE part 2, D-474). `copy_rates_range` moved out of
     * this list on 2026-10-12 by the owner's ruling, for M1 bars over a closed trade's window. These five are
     * what keeps that one name from reading as "prices are allowed now": the two other bar functions take a
     * count, and a tick is the live price the journal has never read (D-411).
     */
    'mt5.copy_rates_from("XAUUSD", 1, start, 10)',
    'mt5.copy_rates_from_pos("XAUUSD", 1, 0, 10)',
    'mt5.copy_ticks_from("XAUUSD", start, 10, 0)',
    'mt5.copy_ticks_range("XAUUSD", unix_from, unix_to, 0)',
    'mt5.symbol_info_tick("XAUUSD")',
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
      'mt5.copy_rates_range("XAUUSD", M1, unix_from, unix_to)',
    ].join('\n')
    expect(rulesIn(source)).toEqual([])
  })

  /**
   * **A bar's fields, measured before `mt5_client.py` gained the call** (EXIT-PRICE part 2, guard first). A bar is a
   * row of a numpy record, read by string key; `time`, `high` and `low` are the three the excursion needs, and the
   * wire names them `time`, `high_scaled` and `low_scaled`.
   *
   * **`open` is the one that does not pass, and the second half holds that**: R8 refuses the name outside
   * `stop_files.py` whether or not a dot precedes it, so `bar.open` is a violation and the read never takes a bar's
   * open — nor its `spread`, which the owner ruled out of the arithmetic. The timeframe is the plain integer MetaTrader
   * defines for M1, because `mt5.TIMEFRAME_M1` is an attribute of the module that is not on the list.
   */
  it('lets a bar’s time, high and low through as keys, and refuses its open by attribute', () => {
    const keys = 'x = (bar["time"], bar["high"], bar["low"])'
    const wireKeys = 'answer = {"symbol": 1, "timeframe": "M1", "bars": [{"time": 1, "high_scaled": 2, "low_scaled": 3}]}'

    expect(rulesIn(keys)).toEqual([])
    expect(rulesIn(wireKeys)).toEqual([])
    expect(rulesIn('x = bar.open')).toEqual(['R8'])
    expect(rulesIn('timeframe = mt5.TIMEFRAME_M1')).toEqual(['R2'])
  })

  /**
   * **SIG-A: a bar's open and close cross when the journal asks with `ohlc=1`** (owner's ruling of 2026-10-31, D-852,
   * amending D-474). They are read as string keys and named `first` in the code; R8 is unchanged — the NAME `open` is
   * still refused everywhere outside `stop_files.py`, with or without a dot, so the builtin cannot slip in beside them.
   */
  it('lets a bar’s open and close through as keys, and still refuses the name open', () => {
    expect(rulesIn('first = price_scaled(float(raw["open"]), digits)\nclose = price_scaled(float(raw["close"]), digits)')).toEqual([])
    expect(rulesIn('bar = {"open_scaled": first, "close_scaled": close}')).toEqual([])
    expect(rulesIn('first = raw.open')).toEqual(['R8'])
    expect(rulesIn('first = open')).toEqual(['R8'])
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

  /**
   * **The day read's own wire keys and words** (day 23A, guard first — measured before `deals.py`
   * gained a line). The attributes it reads are the nine the owner ruled in on 2026-10-08 and are
   * already proven above; what is new is what the connector *names* them on the wire.
   *
   * **`placed_type`, not `order_type`, and that is the point of the test**: R5 refuses any string holding
   * `order_`, so the obvious key would have been refused by the guard rather than by a reviewer — and
   * widening R5 to fit is D-240's forbidden move. `REQUEST_CANCEL` and `CANCELED` are the words worth a
   * second look: neither holds `_send`, `_check` or `_calc`.
   *
   * The balance rows' broker stamps (Addendum B) ride in the same answer, so their key is measured here
   * too.
   */
  it('lets the day read’s order keys, its state and type words, and the balance stamps through', () => {
    const wireKeys = [
      'row = {"ticket": 1, "symbol": 2, "placed_type": 3, "direction": 4, "state": 5,',
      '       "setup_unix": 6, "done_unix": 7, "position_id": 8, "volume_lots_hundredths": 9,',
      '       "price_scale": 10, "entry_scaled": 11, "stop_scaled": 12, "target_scaled": 13}',
      'answer = {"orders": [], "orders_refused": [], "balance_deal_times": []}',
    ].join('\n')
    const words = [
      'PLACED_TYPES = {0: "BUY", 1: "SELL", 2: "BUY_LIMIT", 3: "SELL_LIMIT", 4: "BUY_STOP",',
      '                5: "SELL_STOP", 6: "BUY_STOP_LIMIT", 7: "SELL_STOP_LIMIT", 8: "CLOSE_BY"}',
      'STATES = {0: "STARTED", 1: "PLACED", 2: "CANCELED", 3: "PARTIAL", 4: "FILLED", 5: "REJECTED",',
      '          6: "EXPIRED", 7: "REQUEST_ADD", 8: "REQUEST_MODIFY", 9: "REQUEST_CANCEL"}',
      'refused = {"reason": "symbol-unreadable", "detail": ""}',
      'refused = {"reason": "unconvertible", "detail": "order 1: unknown order state 42"}',
    ].join('\n')

    expect(rulesIn(wireKeys)).toEqual([])
    expect(rulesIn(words)).toEqual([])
  })

  /**
   * **The account's balance and the balance rows' amounts** (day 23B-2, guard first — measured before
   * `normalize.py` or `deals.py` gained a line). The owner ruled `account_info()`'s BALANCE (not equity) in for
   * the reconciliation badge, and the deposits and withdrawals as rows. Both attributes, `account.balance` and a
   * deal's `profit`, are read by name; what is new is the wire's three keys, none holding an R5 fragment.
   */
  it('lets the account balance and the balance rows’ amounts through, by attribute and as wire keys', () => {
    const attributes = 'x = (account.balance, row["profit"], row["ticket"], row["time"])'
    const wireKeys = [
      'account = {"number": 1, "balance_minor": 2}',
      'answer = {"balance_deals": [{"ticket": 1, "broker_time_unix": 2, "amount_minor": 3}]}',
    ].join('\n')

    expect(rulesIn(attributes)).toEqual([])
    expect(rulesIn(wireKeys)).toEqual([])
  })

  /**
   * **The executor's mark on an order, and whether the terminal was connected** (EXEC-SENT-1, D-1101; guard first —
   * measured before `day_orders.py` or `mt5_client.py` gained a line). His ruling of 2026-11-25 15:48 widened the nine
   * order fields to eleven: `magic` and `comment` were measured as attributes on 21C (above); what is new is their wire
   * keys, and `connected` — `terminal.connected`, the attribute `_read` already reads — reported on the deals answer.
   * `terminal_info` is already on the allow-list: no call is added.
   */
  it('lets the order’s mark and the terminal’s connection through, by attribute and as wire keys', () => {
    const attributes = 'x = (raw["magic"], raw["comment"], terminal.connected)'
    const wireKeys = [
      'row = {"magic": 26102201, "comment": "H#umb3jene"}',
      'answer = {"connected": True}',
      'MAX_EXACT_MAGIC = 2**53 - 1',
    ].join('\n')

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

/**
 * **R8 — the connector reads files and writes none** (day 23C, D-371). The recorder's event files and the terminal's
 * log are read by `stop_files.py`, and that file is the only place `open` may appear, in exactly one read-only shape.
 * Its tests may write their temporary fixtures, because nothing under `connector/tests/` runs in his connector.
 */
describe('R8 — files are read, in one file, and never written', () => {
  it.each([
    ['a write mode', 'with open(path, "w") as handle:\n    pass'],
    ['an append mode', 'open(path, "a")'],
    ['a read-write mode', 'open(path, "r+b")'],
    ['a mode passed by name', 'open(path, mode)'],
    ['no mode at all', 'open(path)'],
    ['a mode keyword', 'open(path, mode="w")'],
    ['os.open', 'os.open(path, flags)'],
    ['a path object opened', 'path.open("rb")'],
    ['open passed on as a value', 'reader = open'],
  ])('flags %s, even in stop_files.py', (_label, source) => {
    expect(rulesIn(source, STOP_FILES_FILE)).toEqual(['R8'])
  })

  it('flags a read-only open anywhere but stop_files.py', () => {
    expect(rulesIn('open(path, "rb")')).toEqual(['R8'])
  })

  it.each([
    'path.write_text(text)', 'path.write_bytes(data)', 'path.unlink()', 'path.rmdir()', 'path.rename(other)',
    'path.mkdir()', 'path.touch()', 'os.remove(path)', 'os.replace(a, b)', 'os.makedirs(path)', 'os.truncate(path, 0)',
    'os.chmod(path, 0)', 'import shutil', 'import tempfile',
    // `data-integrity-reviewer`'s ways past the first list (23C-1): each wrote a file with no violation.
    'io.FileIO(path, "w")', 'logging.FileHandler("x.log")', 'import sqlite3', 'import zipfile', 'import tarfile',
    'import shelve', 'import dbm', 'os.symlink(a, b)', 'path.symlink_to(a)', 'os.link(a, b)', 'path.hardlink_to(a)',
    'os.ftruncate(fd, 0)', 'os.utime(path)', 'os.mkfifo(path)', 'os.fdopen(fd, "w")',
    // Its re-check: every log handler that writes a file, by its suffix, and the rest it named.
    'logging.basicConfig(filename="x.log")', 'logging.handlers.RotatingFileHandler(path)',
    'TimedRotatingFileHandler(path)', 'WatchedFileHandler(path)', 'urllib.request.urlretrieve(url, "x")',
    'os.chown(path, 0, 0)', 'os.lchown(path, 0, 0)', 'os.lchmod(path, 0)', 'os.posix_fallocate(fd, 0, 1)',
  ])('flags %s', (source) => {
    expect(rulesIn(source, STOP_FILES_FILE)).toEqual(['R8'])
  })

  it.each(['with open(path, "rb") as handle:\n    data = handle.read()', 'open(path, "r")'])(
    'lets stop_files.py read: %s',
    (source) => {
      expect(rulesIn(source, STOP_FILES_FILE)).toEqual([])
    },
  )

  it('lets a test write its own temporary fixture', () => {
    expect(rulesIn('path.write_bytes(data)\nopen(path, "w")', 'connector/tests/test_stop_files.py')).toEqual([])
  })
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
