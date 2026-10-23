import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { EXECUTOR_SOURCES, executorViolations, type ExecutorRule } from './executor-guard.ts'
import { ROOT } from './source-files.ts'

/**
 * **`HamrahExecutor` can place a pending order and remove its own, and nothing else** (EXEC-2 item 2; spec §1 E-2,
 * E-3). Each rule seen to fire, and seen not to fire on its near-miss (connector-guard's pattern, D-236); then the
 * tree scan over the real EA, with a floor so green never means "scanned nothing". No test here can run MQL5
 * (D-314): this scan and the owner's V-checks are what stand between the EA and a market order.
 */

const SOME_FILE = 'executor/HamrahExecutor.mq5'

const rulesIn = (source: string): ExecutorRule[] =>
  [...new Set(executorViolations(SOME_FILE, source).map((violation) => violation.rule))].sort()

/** A send as the EA writes one: a local request, filled, its action set last, then sent. */
const sendOf = (action: string, extra = ''): string => [
  'bool SendPending(const string id, MqlTradeResult &result)',
  '  {',
  '   MqlTradeRequest request;',
  '   ZeroMemory(request);',
  '   FillPending(request, id);',
  `   request.action = ${action};`,
  extra,
  '   return(OrderSend(request, result));',
  '  }',
].join('\n')

describe('X1 — a trade action other than placing a pending order or removing one', () => {
  it.each([
    ['a market deal', 'request.action = TRADE_ACTION_DEAL;'],
    ['a stop or target moved', 'request.action = TRADE_ACTION_SLTP;'],
    ['an order modified', 'request.action = TRADE_ACTION_MODIFY;'],
    ['a position closed by another', 'request.action = TRADE_ACTION_CLOSE_BY;'],
    ['a market deal named in a comment', '// never TRADE_ACTION_DEAL'],
  ])('fires on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual(['X1'])
  })

  it.each([
    ['a pending order', 'request.action = TRADE_ACTION_PENDING;'],
    ['a removal', 'request.action = TRADE_ACTION_REMOVE;'],
    ['a deal reported by the terminal', 'if(trans.type == TRADE_TRANSACTION_DEAL_ADD) Reconcile();'],
  ])('does not fire on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual([])
  })
})

describe('X2 — a name that closes, changes or opens at market', () => {
  it.each([
    ['a position closed', 'PositionClose(ticket);'],
    ['a position closed by another', 'PositionCloseBy(ticket, other);'],
    ['a position closed in part', 'PositionClosePartial(ticket, 0.01);'],
    ['a stop moved', 'PositionModify(ticket, sl, tp);'],
    ['an order changed', 'OrderModify(ticket, price, sl, tp, ORDER_TIME_GTC, 0);'],
    ['an order sent without waiting for its answer', 'OrderSendAsync(request, result);'],
    ['the trade class', 'CTrade trade;'],
    ['a market buy through an object', 'trade.Buy(0.01, _Symbol);'],
    ['a market sell through a class', 'CTrade::Sell(0.01);'],
  ])('fires on %s', (_label, source) => {
    expect(rulesIn(source)).toContain('X2')
  })

  it.each([
    ['the count of open positions', 'int open = PositionsTotal();'],
    ['the position an order opened', 'long position = HistoryOrderGetInteger(ticket, ORDER_POSITION_ID);'],
    ['a name that merely starts with Buy', 'double BuyLimitPrice = entry;'],
    ['a side as text', 'string side = "BUY";'],
    ['a name that merely contains CTrade', 'int CTradeLog = 0;'],
  ])('does not fire on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual([])
  })
})

describe('X3 — every OrderSend sends a local request whose last action is PENDING or REMOVE', () => {
  it.each([
    ['a request handed in from outside', 'bool Send(MqlTradeRequest &request, MqlTradeResult &result)\n  {\n   return(OrderSend(request, result));\n  }'],
    ['an action from a variable', sendOf('action')],
    ['an action cast from a number', sendOf('(ENUM_TRADE_REQUEST_ACTIONS)5')],
    ['a request changed by a call after its action', sendOf('TRADE_ACTION_PENDING', '   Rewrite(request);')],
    ['a request with no action set', 'bool Send(MqlTradeResult &result)\n  {\n   MqlTradeRequest request;\n   return(OrderSend(request, result));\n  }'],
    ['a request built by a call inside the send', 'bool Send(MqlTradeResult &result)\n  {\n   return(OrderSend(Build(), result));\n  }'],
    ['OrderSend through a macro', '#define SEND OrderSend'],
  ])('fires on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual(['X3'])
  })

  it.each([
    ['a pending order', sendOf('TRADE_ACTION_PENDING')],
    ['a removal', sendOf('TRADE_ACTION_REMOVE')],
    ['an action set twice, the last one pending', sendOf('TRADE_ACTION_REMOVE', '   request.action = TRADE_ACTION_PENDING;')],
    ['OrderSend named in a comment', '// OrderSend is called in two places only'],
  ])('does not fire on %s', (_label, source) => {
    expect(rulesIn(source)).toEqual([])
  })

  it('judges each send inside its own function, not a neighbour’s', () => {
    const source = [
      sendOf('TRADE_ACTION_PENDING'),
      'bool Other(MqlTradeRequest &request, MqlTradeResult &result)',
      '  {',
      '   return(OrderSend(request, result));',
      '  }',
    ].join('\n')
    expect(executorViolations(SOME_FILE, source)).toEqual([
      { path: SOME_FILE, line: 12, rule: 'X3', reason: expect.stringContaining('local MqlTradeRequest') as string },
    ])
  })
})

it('names the line and the reason', () => {
  expect(executorViolations(SOME_FILE, 'int x = 1;\nrequest.action = TRADE_ACTION_DEAL;')).toContainEqual({
    path: SOME_FILE,
    line: 2,
    rule: 'X1',
    reason: expect.stringContaining('TRADE_ACTION_DEAL') as string,
  })
})

describe('the executor in this repository', () => {
  const EXECUTOR = 'executor'
  const OUTPUT = 'executor/tests/selftest-output/'

  const walk = (relative: string): string[] =>
    readdirSync(join(ROOT, relative)).flatMap((name) => {
      const child = `${relative}/${name}`
      return statSync(join(ROOT, child)).isDirectory() ? walk(child) : [child]
    })
  const files = existsSync(join(ROOT, EXECUTOR)) ? walk(EXECUTOR) : []

  it('has an executor folder to scan', () => {
    expect(existsSync(join(ROOT, EXECUTOR)), `${EXECUTOR}/ is missing — the guard would scan nothing`).toBe(true)
  })

  it('holds exactly the EA, its core and the self-test as source — the floor', () => {
    expect(files.filter((file) => /\.(mq5|mqh)$/.test(file)).sort()).toEqual([...EXECUTOR_SOURCES].sort())
  })

  it('holds nothing the scan cannot read: no compiled EA, and text only as the self-test’s copied output', () => {
    const unreadable = files.filter((file) => !/\.(mq5|mqh|md)$/.test(file) && !(file.startsWith(OUTPUT) && file.endsWith('.txt')))
    expect(unreadable).toEqual([])
  })

  it('sends a pending order and a removal, each through a checked OrderSend', () => {
    const source = readFileSync(join(ROOT, 'executor/HamrahExecutor.mq5'), 'utf8')
    expect(source).toMatch(/\.action\s*=\s*TRADE_ACTION_PENDING\s*;/)
    expect(source).toMatch(/\.action\s*=\s*TRADE_ACTION_REMOVE\s*;/)
    expect(source.match(/(?<![A-Za-z0-9_])OrderSend\s*\(/g)).toHaveLength(2)
  })

  it('has no violation in any source file', () => {
    const violations = EXECUTOR_SOURCES.filter((file) => existsSync(join(ROOT, file)))
      .flatMap((file) => executorViolations(file, readFileSync(join(ROOT, file), 'utf8')))
    expect(violations).toEqual([])
  })
})
