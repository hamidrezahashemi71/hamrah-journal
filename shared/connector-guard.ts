import { tokenizePython, type PyToken } from './python-tokens.ts'

/**
 * **The MetaTrader read-only rule, as checks over Python tokens** (`SPEC.md` §2, `PHASE2_MT5_FILL_SPEC.md` §4,
 * D-234, D-236).
 *
 * `read-only-connector.test.ts` runs these over every file under `connector/`; the fixtures in
 * `connector-guard.test.ts` prove each rule fires, and does not fire on its near-misses.
 *
 * ## What this is, and what it is not
 *
 * **A token scan, which is weaker than a syntax-tree walk.** It sees names, strings and punctuation. It does
 * not know what a name is bound to, so it cannot follow a value through a variable. It compensates by
 * refusing every way it knows of to reach a function by a name built at runtime (R4, R5), and by refusing
 * any use of the MetaTrader5 module other than `mt5.<allowed name>` (R2, R3). "The guard forbids order
 * placement" means exactly that list, not more. The escalation, if it ever proves insufficient, is a pytest
 * `ast` walk run outside `verify` (D-236).
 *
 * **It allows calls, not fields.** `symbol_info` returns every field of a symbol. Reading only `digits`
 * from it today is a discipline of the code that calls it, not something any rule here can see (D-237).
 */

/**
 * The only MetaTrader5 functions the connector may call (owner's ruling, day 16).
 *
 * **`history_deals_get` joined the list on day 21, and it is the only addition** — the `#trade` fill
 * reads the opening deal, which D-237 had deferred to exactly this session ("`history_*` before the
 * `#trade` fill"). The three other history functions stay refused and have their own firing cases in
 * `connector-guard.test.ts`: `history_deals_total` answers a count the fill never asks for, and
 * `history_orders_get` is a second surface with its own tickets, which D-233's namespace rule would
 * have to be extended to before anything read it.
 *
 * **`history_orders_get` joined it on day 21C, by the owner's ruling, and D-233 needed no extension
 * after all — because nothing mints a ticket from it.** A deal carries no stop and no target; the order
 * that opened it does, and the deal names that order. Without them a recorded `#trade` has no risk and
 * no R:R, which are the two figures the card exists to produce. The order is read for two prices and
 * the trade's ticket stays `DEAL:<n>`, so the second ticket surface the sentence above was worried
 * about is never entered. `history_deals_total` and `history_orders_total` stay refused: they answer
 * counts nothing here asks for, and each keeps its own firing case.
 *
 * Adding a name here also stops **R5** refusing it as a string, because R5 refuses the names of MT5
 * functions that are *not* on this list. That is one entry doing two jobs, which is why one line is the
 * whole diff both times: establishing it was a measurement, not a reading — `connectorViolations` was
 * run over the call and over every field of the row, as an attribute and as a wire key, before the line
 * was written. Both calls came back R2 and only R2, and no field name of a deal or of an order trips R1
 * or R5 — `type`, `state`, `reason`, `comment`, `external_id` and `position_by_id` included (day 21,
 * day 21C).
 */
export const MT5_ALLOWED: ReadonlySet<string> = new Set([
  'initialize', 'shutdown', 'terminal_info', 'account_info', 'last_error',
  'orders_get', 'positions_get', 'symbol_info', 'history_deals_get', 'history_orders_get',
])

/** Every function the MetaTrader5 package documents — R5 refuses a string spelling any of the others. */
const MT5_FUNCTIONS = [
  'initialize', 'login', 'shutdown', 'version', 'last_error', 'account_info', 'terminal_info',
  'symbols_total', 'symbols_get', 'symbol_info', 'symbol_info_tick', 'symbol_select',
  'market_book_add', 'market_book_get', 'market_book_release',
  'copy_rates_from', 'copy_rates_from_pos', 'copy_rates_range', 'copy_ticks_from', 'copy_ticks_range',
  'orders_total', 'orders_get', 'order_calc_margin', 'order_calc_profit', 'order_check', 'order_send',
  'positions_total', 'positions_get', 'history_orders_total', 'history_orders_get',
  'history_deals_total', 'history_deals_get',
]

/** R4, as the owner named it. */
const RESOLVERS_RULED = ['getattr', '__import__', 'importlib', 'eval', 'exec']

/**
 * R4, **beyond the owner's literal list** — each reaches an attribute, a module or a second interpreter by
 * a name the scan cannot read, so each bypasses R2 exactly as `getattr` does (D-236, `scope-warden`, day 16).
 */
const RESOLVERS_ADDED = [
  'setattr', 'compile', 'globals', 'vars', '__dict__', '__getattribute__', '__builtins__', 'builtins',
  'attrgetter', 'methodcaller', 'getattr_static', 'resolve_name', 'locate', 'ctypes', 'cffi',
  'system', 'popen', 'startfile', 'execv', 'execl', 'spawnv', 'spawnl',
]

/** A subprocess is a second interpreter. One file needs one, for `tasklist` (D-239); nowhere else may. */
const SUBPROCESS_FILE = /^connector\/src\/hamrah_journal_connector\/terminal_process\.py$/

/** The one file that may import the package. */
export const MT5_CLIENT_FILE = 'connector/src/hamrah_journal_connector/mt5_client.py'

/** Where the fake package is installed for the tests; the only place its name may appear as a string. */
const FAKE_INSTALLER = /^connector\/tests\/conftest\.py$/

const R5_FRAGMENTS = ['order_send', 'order_check', 'order_calc', 'trade_action', 'order_', '_send', '_check', '_calc']
const DYNAMIC = new Set([...RESOLVERS_RULED, ...RESOLVERS_ADDED])
const SERVER_WRITE_METHODS = new Set(['do_POST', 'do_PUT', 'do_PATCH', 'do_DELETE'])

export type GuardRule = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6'

export interface Violation {
  readonly path: string
  readonly line: number
  readonly rule: GuardRule
  readonly reason: string
}

/** Every violation in one Python file. `path` is repository-relative with forward slashes. */
export function connectorViolations(path: string, source: string): Violation[] {
  const tokens = tokenizePython(source)
  const found: Violation[] = []
  const hit = (token: PyToken, rule: GuardRule, reason: string): void => {
    found.push({ path, line: token.line, rule, reason })
  }

  tokens.forEach((token, index) => {
    if (token.type === 'name') checkName(path, tokens, index, hit)
  })
  for (const run of adjacentStrings(tokens)) checkString(path, run, hit)
  return found
}

type Hit = (token: PyToken, rule: GuardRule, reason: string) => void

function checkName(path: string, tokens: readonly PyToken[], index: number, hit: Hit): void {
  const token = tokens[index] as PyToken
  const name = token.text
  const next = tokens[index + 1]
  const after = tokens[index + 2]

  if (name === 'order_send' || name === 'order_check' || name.startsWith('order_calc') || name.startsWith('TRADE_ACTION')) {
    hit(token, 'R1', `${name} is the order surface, which the connector may never touch (SPEC.md §2)`)
  }
  if (name === 'mt5' && next?.text === '.' && after?.type === 'name' && !MT5_ALLOWED.has(after.text)) {
    hit(token, 'R2', `mt5.${after.text} is not on the read-only allow-list`)
  }
  if (name === 'mt5' && next?.text !== '.' && !isTheImport(tokens, index - 3)) {
    hit(token, 'R3', 'mt5 may only be used as mt5.<name> — an alias that escapes bypasses the allow-list')
  }
  if (name === 'MetaTrader5' && !(isTheImport(tokens, index - 1) && path === MT5_CLIENT_FILE)) {
    hit(token, 'R3', `MetaTrader5 may only be imported as "import MetaTrader5 as mt5", in ${MT5_CLIENT_FILE}`)
  }
  if (DYNAMIC.has(name)) {
    hit(token, 'R4', `${name} resolves a name at runtime, which a token scan cannot follow`)
  }
  if (name === 'modules' && tokens[index - 1]?.text === '.' && !FAKE_INSTALLER.test(path)) {
    hit(token, 'R4', 'sys.modules looks a module up by name; only the test fake installer may touch it')
  }
  if (name === 'subprocess' && !SUBPROCESS_FILE.test(path)) {
    hit(token, 'R4', 'subprocess starts a second interpreter; only terminal_process.py may use it')
  }
  if (SERVER_WRITE_METHODS.has(name)) {
    hit(token, 'R6', `${name}: the connector's HTTP server answers GET only`)
  }
}

/** `import MetaTrader5 as mt5`, starting at `start`. */
function isTheImport(tokens: readonly PyToken[], start: number): boolean {
  const words = tokens.slice(start, start + 4).map((token) => (token.type === 'name' ? token.text : null))
  return start >= 0 && words.join(' ') === 'import MetaTrader5 as mt5'
}

/** Python joins adjacent literals (`"order_" "send"`), so the check reads them joined. */
function adjacentStrings(tokens: readonly PyToken[]): PyToken[] {
  const runs: PyToken[] = []
  let previous: PyToken | undefined
  for (const token of tokens) {
    if (token.type !== 'string') { previous = undefined; continue }
    if (previous === undefined) {
      previous = { ...token }
      runs.push(previous)
    } else {
      const joined = { ...previous, text: previous.text + token.text }
      runs[runs.length - 1] = joined
      previous = joined
    }
  }
  return runs
}

function checkString(path: string, token: PyToken, hit: Hit): void {
  const text = token.text.normalize('NFKC')
  const lower = text.toLowerCase()
  const fragment = R5_FRAGMENTS.find((part) => lower.includes(part))
  if (fragment !== undefined) {
    hit(token, 'R5', `a string holding "${fragment}" can be assembled into an order function's name`)
  }
  const bare = text.trim()
  if (MT5_FUNCTIONS.includes(bare) && !MT5_ALLOWED.has(bare)) {
    hit(token, 'R5', `a string naming mt5.${bare}, which is not on the allow-list`)
  }
  if (DYNAMIC.has(bare)) {
    hit(token, 'R5', `a string naming ${bare}, a runtime resolver`)
  }
  if (bare === 'MetaTrader5' && !FAKE_INSTALLER.test(path)) {
    hit(token, 'R5', 'a string naming MetaTrader5 is a way to import it by name')
  }
}
