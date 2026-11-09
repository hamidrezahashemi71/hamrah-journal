/**
 * **The recorder EA can never trade** (HAMRAH_DAY_SYNC_SPEC Addendum A; HAMRAH_LIVE_ASSISTANT_SPEC §1.1).
 *
 * The connector's guard (`connector-guard.ts`) reads Python; the recorder is MQL5, which a Python token
 * scan cannot read and R7 keeps out of `connector/` for exactly that reason. This is its own scan, built
 * before the EA (day 23A, guard first), over the raw text — **comments and strings included, on purpose**:
 * a name that appears nowhere cannot be called, and a comment that needs to name a trade function can say
 * "a trade function" instead. Stricter than a syntax walk, and much weaker than the terminal's own
 * switch, which is why the EA is also attached with algo trading OFF (verification V1).
 *
 * What it refuses, each for its reason:
 * - **M1** — every MQL5 name that sends, checks, modifies or closes an order or a position, the standard
 *   library's trade classes, and `TRADE_ACTION_*`. The recorder *watches*; it never acts.
 *   **`MqlTradeRequest` is not on the list, and that is measured, not overlooked**: `OnTradeTransaction`'s
 *   required signature *receives* one, so refusing the name would refuse the event the recorder exists
 *   for. Filling one in is harmless without `OrderSend`/`OrderSendAsync`, which are refused.
 * - **M2** — a way out of this scan: `#import` (a DLL call is code this scan cannot read) and the network
 *   (`WebRequest`, `Socket*`, `SendFTP`, `SendMail`). **`SendNotification` left this list by the owner's ruling of
 *   2026-10-10 (5L-A-2, D-393), and it is the only name that did**: a push to his own phone, through the MetaQuotes ID
 *   he typed into the terminal, is how a level-2 alert reaches him. It sends a text and nothing else; it is not a
 *   trade function, and M1 is unchanged.
 * - **M3** — file damage, and every other way to write: a recorder appends through `FileOpen` alone; it
 *   never deletes or copies, and never writes by `FileSave`, a resource, a template or a database, none of
 *   which pass through M4. **Two names left this list by the owner's ruling of 2026-10-14 (5L-C, D-546), each
 *   pinned to one folder**: `ChartScreenShot` writes a chart picture only into `HamrahJournal\shots\` (a
 *   picture can be written nowhere but the terminal's own Files folder), and `FileMove` only moves such a
 *   picture from there into the same place in the Common folder (`common_flag` `0`, `FILE_COMMON` in its
 *   flags) — so the journal can take it onto a card. Either name used any other way, or named without being
 *   called, is still M3. Neither can act on the account; M1 is unchanged.
 * - **M4** — every `FileOpen` opens `RECORDER_DIR + …` (or a literal under it) in the terminals' Common
 *   folder (`FILE_COMMON`) and, when it writes, shares reads (`FILE_SHARE_READ`), so the journal can read
 *   while the EA writes (Addendum A). A `FileOpen` that is not called on the spot (a macro) is refused.
 * - **M5** — paths: `RECORDER_DIR` is `"HamrahJournal\\"` and nothing else, every backslashed literal
 *   lives under it, and no literal holds `..` or `/`.
 * - **M6** — a failed write is KEPT, never dropped (owner's requirement, 2026-10-08, D-320): a writing
 *   `FileOpen` shares writes as well as reads, and no line says an event "is not recorded" — what the first
 *   EA printed on the path that threw a line away (error 5004, the day file open in Notepad). That the kept
 *   lines are retried on a timer is a fact about the whole file, held by the test against the real EA.
 *
 * **Tightened on 23A-1** after `data-integrity-reviewer` found ten ways past the first cut — `#include
 * <Expert\Expert.mqh>` trades without naming a trade function, `ChartApplyTemplate` attaches another EA,
 * `FileOpen("x.csv", …)` writes in the folder's root — each now a red fixture in `read-only-recorder.test.ts`.
 * Every `#include` is refused (M1): the recorder needs none, and a library is code this scan never reads.
 */

export type RecorderRule = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6'

export interface RecorderViolation {
  readonly path: string
  readonly line: number
  readonly rule: RecorderRule
  readonly reason: string
}

/** Exported for the prep indicator's guard (`indicator-guard.ts`, PREP-1): one list of trade names, never a copy. */
export const TRADE_NAMES = [
  'OrderSend', 'OrderSendAsync', 'OrderCheck', 'OrderCalcMargin', 'OrderCalcProfit',
  'CTrade', 'CPositionInfo', 'COrderInfo', 'MqlTradeCheckResult',
  'PositionClose', 'PositionCloseBy', 'PositionModify', 'OrderModify', 'OrderDelete',
  'Buy', 'Sell', 'BuyLimit', 'SellLimit', 'BuyStop', 'SellStop',
]
export const ESCAPES = [
  '#import', 'WebRequest', 'SocketCreate', 'SocketConnect', 'SocketSend', 'SendFTP', 'SendMail',
  'ChartApplyTemplate',
]
export const FILE_DAMAGE = [
  'FileDelete', 'FileCopy', 'FolderDelete', 'FolderClean',
  'FileSave', 'ResourceSave', 'ChartSaveTemplate', 'DatabaseOpen',
]

/**
 * **A path into the one folder a chart picture is written to and moved within** (5L-C, D-546): the literal
 * `"HamrahJournal\\shots\\"` and then only plain names and literals joined by `+` — no `?:`, no call, no cast, nothing
 * that could choose another path at run time. A literal holding `..` is M5's. Tightened after `data-integrity-reviewer`
 * found that a check of the start alone passed `"…shots\\" == "" ? RECORDER_DIR + "events.csv" : n`.
 */
const SHOTS_PATH = /^"HamrahJournal\\\\shots\\\\"(?:\s*\+\s*(?:[A-Za-z_][A-Za-z0-9_]*|"[^"\\]*"))*$/
/** A move's flags: into the Common folder, replacing a picture of the same name — and nothing else, comments included. */
const MOVE_FLAGS = /^(?:FILE_COMMON(?:\s*\|\s*FILE_REWRITE)?|FILE_REWRITE\s*\|\s*FILE_COMMON)$/
/** The two names that may write only there — checked call by call below, never by name alone. */
const PINNED = /(?<![A-Za-z0-9_])(ChartScreenShot|FileMove)(?![A-Za-z0-9_])(?!\s*\()/

/** The one definition of the folder the EA may write under, exactly as the source must spell it. */
const FOLDER_DEFINITION = /const\s+string\s+RECORDER_DIR\s*=\s*"HamrahJournal\\\\"\s*;/

/** The one folder under `Common\Files` the recorder may touch. */
export const RECORDER_FOLDER = 'HamrahJournal\\\\'

const wordPattern = (names: readonly string[]): RegExp =>
  new RegExp(`(?<![A-Za-z0-9_])(${names.map((name) => name.replace(/[#]/g, '\\$&')).join('|')})(?![A-Za-z0-9_])`)

const TRADE = wordPattern(TRADE_NAMES)
const ESCAPE = wordPattern(ESCAPES)
const DAMAGE = wordPattern(FILE_DAMAGE)

export function recorderViolations(path: string, source: string): RecorderViolation[] {
  const found: RecorderViolation[] = []
  const lines = source.split(/\r?\n/)
  lines.forEach((text, index) => {
    const line = index + 1
    const hit = (rule: RecorderRule, reason: string): void => {
      found.push({ path, line, rule, reason })
    }
    const trade = TRADE.exec(text)
    if (trade !== null || text.includes('TRADE_ACTION_') || /Trade\.mqh|#include/.test(text)) {
      hit('M1', `a trade name: ${trade?.[1] ?? 'a library this scan cannot read'}`)
    }
    const escape = ESCAPE.exec(text)
    if (escape !== null) hit('M2', `a way out of this scan: ${escape[1]}`)
    const damage = DAMAGE.exec(text)
    if (damage !== null) hit('M3', `a recorder writes through FileOpen alone, and never removes or moves a file: ${damage[1]}`)
    if (/(?<![A-Za-z0-9_])FileOpen(?![A-Za-z0-9_])(?!\s*\()/.test(text)) hit('M4', 'FileOpen named without being called — a macro or an alias')
    const pinned = PINNED.exec(text)
    if (pinned !== null) hit('M3', `${pinned[1] ?? ''} named without being called — a macro or an alias`)
    if (/RECORDER_DIR\s*=/.test(text) && !FOLDER_DEFINITION.test(text)) hit('M5', `RECORDER_DIR is ${RECORDER_FOLDER} and nothing else`)
    for (const literal of text.match(/"(?:[^"\\]|\\.)*"/g) ?? []) {
      if (literal.includes('\\\\') && !literal.startsWith(`"${RECORDER_FOLDER}`)) {
        hit('M5', `a path outside ${RECORDER_FOLDER}: ${literal}`)
      }
      if (literal.includes('..') || literal.includes('/')) hit('M5', `a path that could leave ${RECORDER_FOLDER}: ${literal}`)
    }
    if (/not recorded/i.test(text)) hit('M6', 'an event announced as not recorded — a failed write is kept and retried')
  })
  for (const call of callsOf(source, 'ChartScreenShot')) {
    if (!SHOTS_PATH.test(argsOf(call.args)[1] ?? '')) {
      found.push({ path, line: call.line, rule: 'M3', reason: 'a chart picture is written into HamrahJournal\\shots\\ and nowhere else' })
    }
  }
  for (const call of callsOf(source, 'FileMove')) {
    const [from = '', common = '', to = '', flags = '', ...more] = argsOf(call.args)
    if (more.length > 0 || !SHOTS_PATH.test(from) || common !== '0' || !SHOTS_PATH.test(to) || !MOVE_FLAGS.test(flags)) {
      found.push({ path, line: call.line, rule: 'M3', reason: 'a move takes a picture from this terminal’s shots folder into the Common one, and nothing else' })
    }
  }
  for (const call of callsOf(source, 'FileOpen')) {
    if (!/^\s*(RECORDER_DIR\s*\+|"HamrahJournal\\\\)/.test(call.args)) {
      found.push({ path, line: call.line, rule: 'M4', reason: `FileOpen outside ${RECORDER_FOLDER}: its name must start RECORDER_DIR +` })
    }
    if (!call.args.includes('FILE_COMMON')) {
      found.push({ path, line: call.line, rule: 'M4', reason: 'FileOpen without FILE_COMMON' })
    }
    if (call.args.includes('FILE_WRITE') && !call.args.includes('FILE_SHARE_READ')) {
      found.push({ path, line: call.line, rule: 'M4', reason: 'a write that locks the journal out (no FILE_SHARE_READ)' })
    }
    if (call.args.includes('FILE_WRITE') && !call.args.includes('FILE_SHARE_WRITE')) {
      found.push({ path, line: call.line, rule: 'M6', reason: 'a write that fails while another program holds the file (no FILE_SHARE_WRITE)' })
    }
  }
  return found
}

/** Each call of `name(...)` with its whole argument list, which may span lines. */
export function callsOf(source: string, name: string): { line: number; args: string }[] {
  const calls: { line: number; args: string }[] = []
  const pattern = new RegExp(`(?<![A-Za-z0-9_])${name}\\s*\\(`, 'g')
  for (let match = pattern.exec(source); match !== null; match = pattern.exec(source)) {
    let depth = 1
    let end = match.index + match[0].length
    while (end < source.length && depth > 0) {
      if (source[end] === '(') depth += 1
      if (source[end] === ')') depth -= 1
      end += 1
    }
    const line = source.slice(0, match.index).split('\n').length
    calls.push({ line, args: source.slice(match.index + match[0].length, end - 1) })
  }
  return calls
}

/**
 * A call's arguments, each trimmed: split at the commas of its own level — never inside a nested call, a bracket, or
 * a string literal (which may hold a comma, a bracket or an escaped quote).
 */
function argsOf(args: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quoted = false
  let start = 0
  for (let index = 0; index < args.length; index += 1) {
    const char = args[index]
    if (quoted) {
      if (char === '\\') index += 1
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth -= 1
    else if (char === ',' && depth === 0) {
      parts.push(args.slice(start, index).trim())
      start = index + 1
    }
  }
  parts.push(args.slice(start).trim())
  return parts
}
