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
 *
 * **`copy_rates_range` joined it by the owner's ruling of 2026-10-12** (EXIT-PRICE part 2, D-474): a closed
 * trade's furthest price for and against it is read from M1 bars, and no allowed call returned a bar. It is
 * the one bar function allowed — `copy_rates_from`, `copy_rates_from_pos`, both `copy_ticks_*` and
 * `symbol_info_tick` stay refused, each with its own firing case, so this is "bars over a closed window",
 * not "prices are allowed now". Measured first, as the two before it: the call came back R2 and only R2,
 * and a bar's `time`, `high` and `low` trip nothing as string keys. **A bar's `open` is the exception, and
 * it is never read**: R8 refuses the name `open` outside `stop_files.py`, with or without a dot before it.
 */
export const MT5_ALLOWED: ReadonlySet<string> = new Set([
  'initialize', 'shutdown', 'terminal_info', 'account_info', 'last_error',
  'orders_get', 'positions_get', 'symbol_info', 'history_deals_get', 'history_orders_get',
  'copy_rates_range',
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

/**
 * **R8 — the connector reads files and writes none** (day 23C, D-371). The recorder's event files and the terminal's
 * log are the first files it reads, and `stop_files.py` reads them. The rule has two parts:
 * - `open` appears there only, and only as `open(<name>, "rb")` or `open(<name>, "r")`. A mode held in a variable or
 *   passed by keyword is refused, because the scan cannot read it.
 * - Every name that changes the file system is refused anywhere in what runs.
 * Under `connector/tests/` a test may write its temporary fixtures; nothing there runs in his connector.
 */
export const STOP_FILES_FILE = 'connector/src/hamrah_journal_connector/stop_files.py'
const SHIPPED = /^connector\/src\//
const READ_MODES = new Set(['r', 'rb'])
const FILE_WRITERS = new Set([
  'write_text', 'write_bytes', 'unlink', 'rmdir', 'rename', 'renames', 'mkdir', 'makedirs', 'touch', 'remove',
  'removedirs', 'replace', 'truncate', 'chmod', 'shutil', 'tempfile',
  // Writers that need no `open`, found by `data-integrity-reviewer` (23C-1): a raw file object, a log handler, a
  // database or archive module, a link, a change of size or time, a pipe, a descriptor made writable.
  'FileIO', 'FileHandler', 'sqlite3', 'zipfile', 'tarfile', 'shelve', 'dbm', 'symlink', 'symlink_to', 'link',
  'hardlink_to', 'ftruncate', 'utime', 'mkfifo', 'fdopen',
  // Its re-check: a log configured to a file, a download to disk, and ownership or size changed in place.
  'basicConfig', 'urlretrieve', 'chown', 'lchown', 'lchmod', 'posix_fallocate',
])
/** Every log handler that writes a file is named so: `FileHandler`, `RotatingFileHandler`, `WatchedFileHandler`, … */
const isFileWriter = (name: string): boolean => FILE_WRITERS.has(name) || name.endsWith('FileHandler')

const R5_FRAGMENTS =['order_send', 'order_check', 'order_calc', 'trade_action', 'order_', '_send', '_check', '_calc']
const DYNAMIC = new Set([...RESOLVERS_RULED, ...RESOLVERS_ADDED])
const SERVER_WRITE_METHODS = new Set(['do_POST', 'do_PUT', 'do_PATCH', 'do_DELETE'])

export type GuardRule = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R8'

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
  if (SHIPPED.test(path) && name === 'open' && !(path === STOP_FILES_FILE && isReadOnlyOpen(tokens, index))) {
    hit(token, 'R8', `open is allowed only as open(<name>, "rb") or open(<name>, "r"), in ${STOP_FILES_FILE}`)
  }
  if (SHIPPED.test(path) && isFileWriter(name)) {
    hit(token, 'R8', `${name} changes the file system, and the connector writes no file`)
  }
}

/** `open(<name>, "rb")` or `open(<name>, "r")`, called as a builtin rather than reached through an attribute. */
function isReadOnlyOpen(tokens: readonly PyToken[], index: number): boolean {
  const [dot, paren, target, comma, mode, close] = [-1, 1, 2, 3, 4, 5].map((offset) => tokens[index + offset])
  return dot?.text !== '.' && paren?.text === '(' && target?.type === 'name' && comma?.text === ','
    && mode?.type === 'string' && READ_MODES.has(mode.text) && close?.text === ')'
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
