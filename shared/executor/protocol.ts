import { formatScaled } from '../price.ts'

/**
 * **The file protocol between the journal and `HamrahExecutor`** — its shapes and its writer; the readers are
 * `protocol-read.ts`, moved out whole when the two passed the ~250-line rule together. (HAMRAH_PLAN_EXECUTOR_SPEC §3, EXEC-1 item 2). This file
 * is the contract: EXEC-2's EA follows it, never the other way round. Pure — text in, text out.
 *
 * Plain `key=value` lines, `\n`, one file per request, under `Terminal\Common\Files\HamrahJournal\exec\`. Two additions
 * to the spec's v1, both recorded (D-704):
 *
 *   - **`end=1` is the last line of every file.** MQL5 writes a file in pieces, so a file read mid-write is a prefix of
 *     itself; without a terminator a prefix that stops between lines would parse. A file without it is absent.
 *   - **A CANCEL names its order** (`target=<PLACE id>`): the spec's CANCEL has an id of its own and nothing saying which
 *     order. CANCEL_ALL names none — it removes every order of the EA's magic and its `H#` comments.
 *   - **A FILLED answer carries `position=<n>`**: a #trade card holds its `DEAL:` and `POSITION:` tickets, never the
 *     order's, so «از پلن» is matched by the position the EA saw the fill open (D-704).
 *   - **UX-10C (EA 1.02, D-1016):** a PLACE may carry a price cancel (`cancel_price` + `cancel_when`), a REMOVED the
 *     EA made for it says `cause=PRICE`, and the EA writes `expiry-<login>.txt`. Each is new to a reader only when the
 *     journal asked for it — an old journal beside EA 1.02 reads every file it read before, unchanged.
 *
 * **The EA handles requests in their `created_broker` order** (data-integrity-reviewer, M2): file names are random, so a
 * directory's order says nothing. The journal also writes a cancel only for an order already answered PLACED.
 *
 * Every reader **fails closed**: a key it does not know, a key twice, a value out of its alphabet, a missing key, or no
 * `end=1` — and the file reads as absent, never as a status (the brief's "a malformed or partial ack is absent").
 */
export const PROTOCOL_VERSION = 1
export const EXEC_FOLDER = 'exec'
export const ID_LENGTH = 8

export const REQUEST_OPS = ['PLACE', 'CANCEL', 'CANCEL_ALL'] as const
export type RequestOp = (typeof REQUEST_OPS)[number]

/** What the EA says happened to a request (spec §3). SENT is the journal's own word for "written, no answer yet". */
export const ACK_STATUSES = ['WOULD_PLACE', 'PLACED', 'REFUSED', 'REMOVED', 'EXPIRED', 'FILLED'] as const
export type AckStatus = (typeof ACK_STATUSES)[number]

/** Spec §4.2's refusal codes, in its order — shared with the EA's README (EXEC-2). */
export const REFUSAL_CODES = [
  'BAD_FILE', 'BAD_TOKEN', 'WRONG_LOGIN', 'STALE', 'DUPLICATE_ID', 'UNKNOWN_SYMBOL', 'NO_SL', 'NO_TP', 'SL_WRONG_SIDE',
  'TP_WRONG_SIDE', 'TOO_CLOSE', 'LOTS_INVALID', 'LOTS_ABOVE_MAX', 'RISK_ABOVE_MAX', 'MAX_PENDINGS', 'EXPIRY_INVALID',
  'DISABLED', 'SEND_FAILED',
] as const
export type RefusalCode = (typeof REFUSAL_CODES)[number]

/** The codes a CANCEL or CANCEL_ALL can be refused with — a cancel names no prices, lots or symbol. */
export const CANCEL_REFUSAL_CODES = ['BAD_FILE', 'BAD_TOKEN', 'WRONG_LOGIN', 'STALE', 'DUPLICATE_ID', 'DISABLED', 'SEND_FAILED'] as const satisfies readonly RefusalCode[]
export type CancelRefusalCode = (typeof CANCEL_REFUSAL_CODES)[number]

/** Why a cancel was written (spec §3's `reason`). The GATE_ and DAY_END ones are E-6's. */
export const CANCEL_REASONS = ['OWNER', 'PLAN_CLOSED', 'GATE_R1', 'GATE_R6', 'GATE_R29', 'GATE_R9', 'DAY_END'] as const
export type CancelReason = (typeof CANCEL_REASONS)[number]

export const ORDER_TYPES = ['BUY_LIMIT', 'BUY_STOP', 'SELL_LIMIT', 'SELL_STOP'] as const
export type OrderType = (typeof ORDER_TYPES)[number]

/**
 * **A price cancel** (UX-10C, D-1016): the EA removes the pending order when the Bid reaches `price` — at or above it
 * (GE) or at or below it (LE), the side fixed by the journal at the send. Both keys or neither: a PLACE has 13 keys or
 * 15, and 14 is BAD_FILE on every side (data-integrity-reviewer, M2).
 */
export const CANCEL_WHENS = ['GE', 'LE'] as const
export type CancelWhen = (typeof CANCEL_WHENS)[number]
export interface PriceCancel {
  /** At the symbol's own digits, as `entry` is. */
  readonly price: string
  readonly when: CancelWhen
}

/** Why the EA removed an order of its own accord (UX-10C): only its price — a time is EXPIRED, a cancel the journal's. */
export const END_CAUSES = ['PRICE'] as const
export type EndCause = (typeof END_CAUSES)[number]

export type Side = 'BUY' | 'SELL'

/** A broker wall-clock instant as the files carry it — `2026-10-22T12:52:00`, no zone. */
export const BROKER_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/
export const ID = /^[0-9a-z]{8}$/
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const LOGIN = /^[1-9]\d{0,17}$/
export const DECIMAL = /^\d+(\.\d+)?$/
export const TICKET = /^[1-9]\d{0,19}$/
export const INTEGER = /^-?\d{1,10}$/
/** A symbol as MetaTrader names one: letters, digits and the few marks brokers add (`XAUUSD.r`, `US30#`). */
export const SYMBOL = /^[A-Za-z0-9._#+-]{1,31}$/
/** The shared secret: what Settings → «حساب» accepts — no `=`, no space, no line break, so it is one value. */
export const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

export interface PlaceRequest {
  readonly op: 'PLACE'
  readonly id: string
  readonly plan: string
  readonly login: number
  readonly symbol: string
  readonly side: Side
  /** As text, already at the symbol's digits — the journal never sends a float. */
  readonly entry: string
  readonly sl: string
  readonly tp: string
  readonly lots: string
  readonly expires_broker: string
  /** His price condition (UX-10C), or none. A live order's conditions are never changed: cancel and send again (his Q2). */
  readonly cancel: PriceCancel | null
  readonly created_broker: string
  readonly token: string
}

export interface CancelRequest {
  readonly op: 'CANCEL'
  readonly id: string
  readonly target: string
  readonly login: number
  readonly created_broker: string
  readonly token: string
  readonly reason: CancelReason
}

export interface CancelAllRequest {
  readonly op: 'CANCEL_ALL'
  readonly id: string
  readonly login: number
  readonly created_broker: string
  readonly token: string
  readonly reason: CancelReason
}

export type ExecRequest = PlaceRequest | CancelRequest | CancelAllRequest

export interface Ack {
  readonly id: string
  readonly status: AckStatus
  readonly at_broker: string
  /** Tickets as the digits the EA wrote — never a number, which loses digits past 2^53. */
  readonly order: string | null
  readonly position: string | null
  readonly type: OrderType | null
  readonly price: string | null
  readonly sl: string | null
  readonly tp: string | null
  readonly lots: string | null
  readonly code: number | null
  readonly reason: RefusalCode | null
  /** On a REMOVED the EA made of its own accord: why (UX-10C). Never on any other status. */
  readonly cause: EndCause | null
}

/**
 * The EA's two modes, and the simulator's (SIM-2, D-744): `SIM` is written only by the replay's double of the EA, in
 * the SIM journal's own exec folder — his EA writes DRY_RUN or LIVE and nothing else. It reads as healthy as LIVE does.
 */
export const HEARTBEAT_MODES = ['DRY_RUN', 'LIVE', 'SIM'] as const

export interface Heartbeat {
  readonly login: number
  readonly mode: (typeof HEARTBEAT_MODES)[number]
  readonly enabled: boolean
  /**
   * The terminal's «Algo Trading» button and the EA's own permission, both on (EA 1.01, WRAP-3-LIVE item 1, D-761) —
   * `null` from an EA that does not write it: not known, which S8 reads as ✖, never as on.
   */
  readonly trade_allowed: boolean | null
  readonly magic: number
  readonly version: string
}

export const requestFileOf = (login: number, id: string): string => `req-${String(login)}-${id}.txt`
export const ackFileOf = (login: number, id: string, n: number): string => `ack-${String(login)}-${id}-${String(n)}.txt`
export const heartbeatFileOf = (login: number): string => `heartbeat-${String(login)}.txt`
// The EA's expiry report, `expiry-<login>.txt` (1.02, UX-10C), is `expiry-report.ts`'s.

/** An ack file's name read back — the request it answers and its place in the sequence — or null: not an ack. */
export function ackNameOf(name: string): { login: number; id: string; n: number } | null {
  const match = /^ack-([1-9]\d{0,17})-([0-9a-z]{8})-([1-9]\d{0,5})\.txt$/.exec(name)
  if (match === null) return null
  return { login: Number(match[1]), id: match[2] ?? '', n: Number(match[3]) }
}

/**
 * **A new request id**: eight base-36 characters from the bytes given (the caller's `crypto.randomBytes(8)`), so this
 * stays pure. Uniqueness is the ledger's PRIMARY KEY's, not this function's — a collision is a refused insert.
 */
export function execIdOf(bytes: Uint8Array): string {
  if (bytes.length < ID_LENGTH) throw new Error(`an id needs ${String(ID_LENGTH)} random bytes`)
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
  return Array.from(bytes.subarray(0, ID_LENGTH), (byte) => alphabet[byte % 36] ?? '0').join('')
}

/** A scaled price as the request carries it, at the instrument's own digits (C4: from its row, never assumed). */
export const priceTextOf = (scaled: number, priceScale: number): string => formatScaled(scaled, priceScale)
/** Lots from hundredths — `19` is `0.19`. */
export const lotsTextOf = (hundredths: number): string => formatScaled(hundredths, 100)

/** Any of the protocol's files from its pairs: `v=1` first, `end=1` last, each line ended by `\n`. */
export function linesOf(pairs: readonly (readonly [string, string])[]): string {
  return `${[['v', String(PROTOCOL_VERSION)] as const, ...pairs, ['end', '1'] as const].map(([key, value]) => `${key}=${value}`).join('\n')}\n`
}

/** A request as the file holds it — keys in one fixed order, so two writes of one request are byte-equal. */
export function formatRequest(request: ExecRequest): string {
  const head = [['op', request.op], ['id', request.id]] as const
  const tail = [['created_broker', request.created_broker], ['token', request.token]] as const
  switch (request.op) {
    case 'PLACE': {
      const cancel = request.cancel === null ? [] : [['cancel_price', request.cancel.price], ['cancel_when', request.cancel.when]] as const
      return linesOf([...head, ['plan', request.plan], ['login', String(request.login)], ['symbol', request.symbol], ['side', request.side],
        ['entry', request.entry], ['sl', request.sl], ['tp', request.tp], ['lots', request.lots], ['expires_broker', request.expires_broker], ...cancel, ...tail])
    }
    case 'CANCEL':
      return linesOf([...head, ['target', request.target], ['login', String(request.login)], ...tail, ['reason', request.reason]])
    case 'CANCEL_ALL':
      return linesOf([...head, ['login', String(request.login)], ...tail, ['reason', request.reason]])
  }
}

/** An ack as the EA writes one — for the tests and EXEC-2's self-test fixtures, so both sides share one shape. */
export function formatAck(ack: Ack): string {
  const pairs: [string, string][] = [['id', ack.id], ['status', ack.status]]
  const add = (key: string, value: string | number | null): void => { if (value !== null) pairs.push([key, String(value)]) }
  add('order', ack.order)
  add('position', ack.position)
  add('type', ack.type)
  add('price', ack.price)
  add('sl', ack.sl)
  add('tp', ack.tp)
  add('lots', ack.lots)
  add('code', ack.code)
  add('reason', ack.reason)
  add('cause', ack.cause)
  pairs.push(['at_broker', ack.at_broker])
  return linesOf(pairs)
}

export function formatHeartbeat(heartbeat: Heartbeat, atBroker: string): string {
  const allowed = heartbeat.trade_allowed === null ? [] : [['trade_allowed', heartbeat.trade_allowed ? '1' : '0'] as const]
  return linesOf([['login', String(heartbeat.login)], ['mode', heartbeat.mode], ['enabled', heartbeat.enabled ? '1' : '0'], ...allowed,
    ['magic', String(heartbeat.magic)], ['version', heartbeat.version], ['at_broker', atBroker]])
}
