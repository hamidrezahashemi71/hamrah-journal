/**
 * **`HamrahExecutor` can place a pending order and remove its own, and nothing else** (EXEC-2 item 2; spec §1 E-2,
 * E-3; HAMRAH_PLAN_EXECUTOR_SPEC §6). The recorder's guard (`recorder-guard.ts`) refuses every trade name, because
 * the recorder only watches; this EA must trade, so its scan allows exactly the two actions the ruling allows and
 * refuses every way past them. Like the recorder's, it reads the raw text — **comments included, on purpose** for X1
 * and X2: a name that appears nowhere cannot be called, and a comment can say "a market deal" instead.
 *
 * - **X1** — every `TRADE_ACTION_*` but `PENDING` and `REMOVE`: no market deal, no stop/target move, no order change,
 *   no close-by.
 * - **X2** — every name that closes or changes a position or an order, sends without waiting for the answer, or
 *   reaches the standard library's trade class (`CTrade`, whole — its `Buy`/`Sell` are market orders).
 * - **X3** — every `OrderSend(request, …)` sends a request **declared in its own function**, whose **last** `.action =`
 *   before the call is the literal `TRADE_ACTION_PENDING` or `TRADE_ACTION_REMOVE`, and which nothing touches after
 *   that line — no call is handed it, nothing is copied over it. So no helper, parameter or cast can carry another
 *   action into a send. `OrderSend` named without being called (a macro) is refused. Comments and strings are blanked
 *   for this rule only: it reads the code's shape, and a comment saying where the sends are is not one.
 *
 * Scope-warden on EXEC-2 (D-714) kept it to these three: a pending action cannot carry a market type (the trade
 * server refuses it), and the recorder's file and include rules would be speculation here. The one `#include` the EA
 * has is its own core, which this scan reads as well (`EXECUTOR_SOURCES`).
 */

export type ExecutorRule = 'X1' | 'X2' | 'X3'

export interface ExecutorViolation {
  readonly path: string
  readonly line: number
  readonly rule: ExecutorRule
  readonly reason: string
}

/** Every MQL5 file the executor folder may hold — the floor of the tree scan, so green never means "scanned nothing". */
export const EXECUTOR_SOURCES = ['executor/HamrahExecutor.mq5', 'executor/HamrahExecutorCore.mqh', 'executor/tests/ExecutorSelfTest.mq5'] as const

const ALLOWED_ACTIONS = new Set(['PENDING', 'REMOVE'])

const FORBIDDEN_NAMES: readonly { readonly pattern: RegExp; readonly name: string }[] = [
  { pattern: /(?<![A-Za-z0-9_])PositionClose[A-Za-z0-9_]*/, name: 'PositionClose' },
  { pattern: /(?<![A-Za-z0-9_])PositionModify(?![A-Za-z0-9_])/, name: 'PositionModify' },
  { pattern: /(?<![A-Za-z0-9_])OrderModify(?![A-Za-z0-9_])/, name: 'OrderModify' },
  { pattern: /(?<![A-Za-z0-9_])OrderSendAsync(?![A-Za-z0-9_])/, name: 'OrderSendAsync' },
  { pattern: /(?<![A-Za-z0-9_])CTrade(?![A-Za-z0-9_])/, name: 'CTrade' },
  { pattern: /(?:\.|::)\s*(?:Buy|Sell)\s*\(|::\s*(?:Buy|Sell)(?![A-Za-z0-9_])/, name: 'a market Buy or Sell' },
]

export function executorViolations(path: string, source: string): ExecutorViolation[] {
  const found: ExecutorViolation[] = []
  source.split(/\r?\n/).forEach((text, index) => {
    const hit = (rule: ExecutorRule, reason: string): void => {
      found.push({ path, line: index + 1, rule, reason })
    }
    for (const match of text.matchAll(/TRADE_ACTION_([A-Z_]*)/g)) {
      if (!ALLOWED_ACTIONS.has(match[1] ?? '')) hit('X1', `a trade action other than placing a pending order or removing one: ${match[0]}`)
    }
    for (const { pattern, name } of FORBIDDEN_NAMES) {
      if (pattern.test(text)) hit('X2', `a name that closes, changes or trades at market: ${name}`)
    }
  })
  found.push(...sendViolations(path, source))
  return found.sort((a, b) => a.line - b.line)
}

/** X3, call by call, over the code with its comments and strings blanked (lengths and lines kept). */
function sendViolations(path: string, source: string): ExecutorViolation[] {
  const code = blanked(source)
  const found: ExecutorViolation[] = []
  const name = /(?<![A-Za-z0-9_])OrderSend(?![A-Za-z0-9_])/g
  for (let match = name.exec(code); match !== null; match = name.exec(code)) {
    const at = match.index
    const hit = (reason: string): void => {
      found.push({ path, line: code.slice(0, at).split('\n').length, rule: 'X3', reason })
    }
    const after = code.slice(at + match[0].length)
    const call = /^\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,/.exec(after)
    if (!/^\s*\(/.test(after)) {
      hit('OrderSend named without being called — a macro or an alias')
      continue
    }
    if (call === null) {
      hit('OrderSend must be handed a request by its name, not one built inside the call')
      continue
    }
    const request = call[1] ?? ''
    const body = functionBodyBefore(code, at)
    if (body === null || !new RegExp(`(?<![A-Za-z0-9_])MqlTradeRequest\\s+${request}(?![A-Za-z0-9_])`).test(body)) {
      hit(`OrderSend sends ${request}, which is not a local MqlTradeRequest of its own function`)
      continue
    }
    const assignments = [...body.matchAll(new RegExp(`(?<![A-Za-z0-9_.])${request}\\s*\\.\\s*action\\s*=(?!=)\\s*([^;]*);`, 'g'))]
    const last = assignments.at(-1)
    if (last === undefined) {
      hit(`OrderSend sends ${request} with no action set in its own function`)
      continue
    }
    const action = (last[1] ?? '').trim()
    if (action !== 'TRADE_ACTION_PENDING' && action !== 'TRADE_ACTION_REMOVE') {
      hit(`the last action ${request} is given before OrderSend is ${action}, not the literal TRADE_ACTION_PENDING or TRADE_ACTION_REMOVE`)
      continue
    }
    const tail = body.slice((last.index ?? 0) + last[0].length)
    const touched = new RegExp(`[(,]\\s*&?\\s*${request}\\s*[,)]|(?<![A-Za-z0-9_.])${request}\\s*=(?!=)|${request}\\s*\\.\\s*action\\s*[+\\-|&^]?=`)
    if (touched.test(tail)) hit(`${request} is handed to a call or overwritten after its action is set, before OrderSend`)
  }
  return found
}

/** The code from the opening brace of the top-level block holding `at` up to `at`; null when `at` is at file level. */
function functionBodyBefore(code: string, at: number): string | null {
  let depth = 0
  let start: number | null = null
  for (let index = 0; index < at; index += 1) {
    if (code[index] === '{') {
      if (depth === 0) start = index
      depth += 1
    } else if (code[index] === '}') {
      depth = Math.max(0, depth - 1)
      if (depth === 0) start = null
    }
  }
  return start === null ? null : code.slice(start, at)
}

/** The source with every comment and string or character literal turned to spaces, its line breaks kept. */
function blanked(source: string): string {
  let out = ''
  let index = 0
  const blank = (text: string): string => text.replace(/[^\n]/g, ' ')
  while (index < source.length) {
    const rest = source.slice(index)
    const comment = /^\/\/[^\n]*|^\/\*[\s\S]*?(?:\*\/|$)/.exec(rest)
    const literal = /^"(?:[^"\\\n]|\\.)*"?|^'(?:[^'\\\n]|\\.)*'?/.exec(rest)
    const skipped = comment?.[0] ?? literal?.[0]
    if (skipped !== undefined && skipped !== '') {
      out += blank(skipped)
      index += skipped.length
    } else {
      out += source[index] ?? ''
      index += 1
    }
  }
  return out
}
