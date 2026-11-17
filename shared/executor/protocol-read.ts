import {
  ACK_STATUSES, BROKER_TIME, CANCEL_REASONS, CANCEL_WHENS, DECIMAL, END_CAUSES, HEARTBEAT_MODES, ID, INTEGER, LOGIN, ORDER_TYPES, PROTOCOL_VERSION,
  REFUSAL_CODES, REQUEST_OPS, SYMBOL, TICKET, TOKEN, UUID, type Ack, type AckStatus, type ExecRequest, type Heartbeat,
} from './protocol.ts'

/**
 * **The protocol's readers** (EXEC-1 item 2, D-704) — the EA's answers and heartbeat as the journal reads them, and a
 * request read back as the EA's validator reads it first. Moved out of `protocol.ts` whole. Every reader **fails
 * closed**: a key it does not know, a key twice, a value out of its alphabet, a missing key, or no `end=1` — and the
 * file reads as absent, never as a status.
 */
/** `key=value` lines into a map — null for anything that is not exactly that, ended by `end=1`, of version 1. */
export function pairsOf(text: string, allowed: ReadonlySet<string>): Map<string, string> | null {
  if (!text.endsWith('\n')) return null
  const lines = text.slice(0, -1).split('\n')
  if (lines.at(-1) !== 'end=1' || lines[0] !== `v=${String(PROTOCOL_VERSION)}`) return null
  const pairs = new Map<string, string>()
  for (const line of lines.slice(1, -1)) {
    const at = line.indexOf('=')
    if (at <= 0) return null
    const key = line.slice(0, at)
    const value = line.slice(at + 1)
    if (!allowed.has(key) || pairs.has(key) || value === '' || /[\r\0]/.test(value)) return null
    pairs.set(key, value)
  }
  return pairs
}

export const member = <T extends string>(values: readonly T[], value: string | undefined): T | null =>
  value !== undefined && (values as readonly string[]).includes(value) ? (value as T) : null
export const matching = (pattern: RegExp, value: string | undefined): string | null => (value !== undefined && pattern.test(value) ? value : null)

const REQUEST_KEYS = new Set([
  'op', 'id', 'plan', 'login', 'symbol', 'side', 'entry', 'sl', 'tp', 'lots', 'expires_broker', 'cancel_price', 'cancel_when', 'created_broker', 'token',
  'target', 'reason',
])
const PLACE_KEYS = ['plan', 'symbol', 'side', 'entry', 'sl', 'tp', 'lots', 'expires_broker'] as const
const PRICE_CANCEL_KEYS = ['cancel_price', 'cancel_when'] as const

/** A request file read back — what the EA's validator reads first; null is BAD_FILE. */
export function parseRequest(text: string): ExecRequest | null {
  const pairs = pairsOf(text, REQUEST_KEYS)
  if (pairs === null) return null
  const op = member(REQUEST_OPS, pairs.get('op'))
  const id = matching(ID, pairs.get('id'))
  const login = matching(LOGIN, pairs.get('login'))
  const created = matching(BROKER_TIME, pairs.get('created_broker'))
  const token = matching(TOKEN, pairs.get('token'))
  if (op === null || id === null || login === null || created === null || token === null) return null
  const common = { id, login: Number(login), created_broker: created, token }
  const expected = (keys: readonly string[]): boolean => pairs.size === keys.length + 5 && keys.every((key) => pairs.has(key))
  if (op === 'PLACE') {
    // 13 keys, or 15 with both of the price cancel's; one of them alone (14) is no request (UX-10C, M2).
    const priced = PRICE_CANCEL_KEYS.some((key) => pairs.has(key))
    if (!expected([...PLACE_KEYS, ...(priced ? PRICE_CANCEL_KEYS : [])])) return null
    const plan = matching(UUID, pairs.get('plan'))
    const symbol = matching(SYMBOL, pairs.get('symbol'))
    const side = member(['BUY', 'SELL'] as const, pairs.get('side'))
    const [entry, sl, tp, lots] = ['entry', 'sl', 'tp', 'lots'].map((key) => matching(DECIMAL, pairs.get(key)))
    const expires = matching(BROKER_TIME, pairs.get('expires_broker'))
    if (plan === null || symbol === null || side === null || entry == null || sl == null || tp == null || lots == null || expires === null) return null
    const price = matching(DECIMAL, pairs.get('cancel_price'))
    const when = member(CANCEL_WHENS, pairs.get('cancel_when'))
    if (priced && (price === null || when === null)) return null
    return { op, ...common, plan, symbol, side, entry, sl, tp, lots, expires_broker: expires, cancel: priced && price !== null && when !== null ? { price, when } : null }
  }
  const reason = member(CANCEL_REASONS, pairs.get('reason'))
  if (reason === null) return null
  if (op === 'CANCEL') {
    const target = matching(ID, pairs.get('target'))
    return expected(['target', 'reason']) && target !== null ? { op, ...common, target, reason } : null
  }
  return expected(['reason']) ? { op, ...common, reason } : null
}

const ACK_KEYS = new Set(['id', 'status', 'order', 'position', 'type', 'price', 'sl', 'tp', 'lots', 'code', 'reason', 'cause', 'at_broker'])

/** What an answer of each status must carry — a FILLED with no position is not an answer, it is a partial file. */
const REQUIRED_BY_STATUS: Readonly<Record<AckStatus, readonly string[]>> = {
  WOULD_PLACE: ['type', 'price', 'sl', 'tp', 'lots'],
  PLACED: ['order', 'type', 'price', 'sl', 'tp', 'lots'],
  REFUSED: ['reason'],
  REMOVED: [],
  EXPIRED: [],
  FILLED: ['order', 'position'],
}

/** An answer file read back, or null — absent, never a status (the brief). */
export function parseAck(text: string): Ack | null {
  const pairs = pairsOf(text, ACK_KEYS)
  if (pairs === null) return null
  const id = matching(ID, pairs.get('id'))
  const status = member(ACK_STATUSES, pairs.get('status'))
  const at = matching(BROKER_TIME, pairs.get('at_broker'))
  if (id === null || status === null || at === null) return null
  if (!REQUIRED_BY_STATUS[status].every((key) => pairs.has(key))) return null
  const optional = (key: string, pattern: RegExp): string | null | undefined => {
    const value = pairs.get(key)
    if (value === undefined) return null
    return pattern.test(value) ? value : undefined
  }
  const order = optional('order', TICKET)
  const position = optional('position', TICKET)
  const price = optional('price', DECIMAL)
  const sl = optional('sl', DECIMAL)
  const tp = optional('tp', DECIMAL)
  const lots = optional('lots', DECIMAL)
  const code = optional('code', INTEGER)
  const typeText = pairs.get('type')
  const type = typeText === undefined ? null : member(ORDER_TYPES, typeText)
  const reasonText = pairs.get('reason')
  const reason = reasonText === undefined ? null : member(REFUSAL_CODES, reasonText)
  if ([order, position, price, sl, tp, lots, code].some((value) => value === undefined)) return null
  if ((typeText !== undefined && type === null) || (reasonText !== undefined && reason === null)) return null
  if (reason !== null && status !== 'REFUSED') return null
  // UX-10C: `cause` only on a REMOVED, and only PRICE — anything else is no answer at all (data-integrity-reviewer).
  const causeText = pairs.get('cause')
  const cause = causeText === undefined ? null : member(END_CAUSES, causeText)
  if (causeText !== undefined && (cause === null || status !== 'REMOVED')) return null
  return {
    id, status, at_broker: at,
    order: order ?? null,
    position: position ?? null,
    type, price: price ?? null, sl: sl ?? null, tp: tp ?? null, lots: lots ?? null,
    code: code == null ? null : Number(code),
    reason,
    cause,
  }
}

const HEARTBEAT_KEYS = new Set(['login', 'mode', 'enabled', 'trade_allowed', 'magic', 'version', 'at_broker'])

/** The EA's heartbeat file (spec §5) read back, or null. Its age is the file's own time, read by the caller. */
export function parseHeartbeat(text: string): Heartbeat | null {
  const pairs = pairsOf(text, HEARTBEAT_KEYS)
  if (pairs === null) return null
  const login = matching(LOGIN, pairs.get('login'))
  const mode = member(HEARTBEAT_MODES, pairs.get('mode'))
  const enabled = member(['0', '1'] as const, pairs.get('enabled'))
  const magic = matching(/^[1-9]\d{0,9}$/, pairs.get('magic'))
  const version = matching(/^\d{1,3}\.\d{1,3}$/, pairs.get('version'))
  // Optional: an EA before 1.01 does not write it (WRAP-3-LIVE item 1) — absent is not known; a value out of 0/1 is no file.
  const allowedText = pairs.get('trade_allowed')
  const allowed = allowedText === undefined ? null : member(['0', '1'] as const, allowedText)
  if (login === null || mode === null || enabled === null || magic === null || version === null) return null
  if (allowedText !== undefined && allowed === null) return null
  return { login: Number(login), mode, enabled: enabled === '1', trade_allowed: allowed === null ? null : allowed === '1', magic: Number(magic), version }
}
