import { brokerStampIso } from '../../broker-clock.ts'
import { formatMinor } from '../../money.ts'
import { formatScaled } from '../../price.ts'
import { shortMoodName } from '../../day-mood/gate.ts'
import type { AlertLevel, Measured } from '../../schemas/alert-event.ts'
import { MoodSchema } from '../../schemas/day-mood.ts'
import type { RuleId } from '../facts.ts'
import { bpText } from '../prop.ts'
import { partsOf } from '../r17-reason.ts'
import { PUSH_TEXT_MAX, pushSafe } from './queue-line.ts'

/**
 * **An alert as the short English line his phone shows** (5L-A-2; owner's ruling 2026-10-10: short English, as every
 * server sentence is — D-159). Pure, and ASCII by construction: the queue file carries nothing else.
 *
 * `SENTENCES` is typed by `RuleId`, so a rule added to the guard does not compile until it has its sentence here. An
 * alert read back from the table under an id this code does not know is still named, never dropped. A figure that is
 * not in `measured` prints as `?`, never as a zero that would read as a measurement.
 */
export interface PushAlert {
  readonly rule: string
  readonly level: AlertLevel
  readonly step: number
  readonly measured: Measured
}

const MISSING = '?'
const pad = (value: number): string => String(value).padStart(2, '0')

function figures(alert: PushAlert, currency: string) {
  const number = (key: string, format: (value: number) => string): string => {
    const value = alert.measured[key]
    return typeof value === 'number' ? format(value) : MISSING
  }
  return {
    symbol: typeof alert.measured.symbol === 'string' ? alert.measured.symbol : MISSING,
    /** A loss is said as an amount, and thousands are not separated: the queue line holds no comma. */
    money: (key: string): string => number(key, (minor) => `${formatMinor(Math.abs(minor)).replaceAll(',', '')} ${currency}`),
    /** A figure with a later one added to it — R11's risk with its exit cost; a row from before the second holds the first alone. */
    sum: (key: string, added: string): string => {
      const more = alert.measured[added]
      return number(key, (minor) => `${formatMinor(minor + (typeof more === 'number' ? more : 0)).replaceAll(',', '')} ${currency}`)
    },
    count: (key: string): string => number(key, String),
    lots: (key: string): string => number(key, (hundredths) => `${String(Math.trunc(hundredths / 100))}.${pad(hundredths % 100)}`),
    duration: (key: string): string => number(key, (seconds) => (seconds < 60 ? `${String(seconds)} s` : `${String(Math.trunc(seconds / 60))} min`)),
    clock: (key: string): string => number(key, (minute) => `${pad(Math.trunc(minute / 60))}:${pad(minute % 60)}`),
    /** A price, at the scale the alert measured it in. */
    price: (key: string): string => {
      const scale = alert.measured.price_scale
      return typeof scale === 'number' && scale > 0 ? number(key, (scaled) => formatScaled(scaled, scale)) : MISSING
    },
    has: (key: string): boolean => typeof alert.measured[key] === 'number',
    number,
    text: (key: string): string => (typeof alert.measured[key] === 'string' ? alert.measured[key] : MISSING),
    /** A broker time's `HH:MM`, on the broker's own clock. */
    brokerClock: (key: string): string => number(key, (unix) => brokerStampIso(unix).slice(11, 16)),
  }
}

type Say = (alert: PushAlert, read: ReturnType<typeof figures>) => string

/** R17's parts as the phone reads them (session 6; `exit` GREEN-3): the ones the screen names, in English as every push is. */
const R17_PUSH_PARTS = { reason: 'reason', setup: 'setup', adherence: 'plan answer', exit: 'exit reason' } as const

const SENTENCES: Record<RuleId, Say> = {
  R1: (alert, read) => `daily loss at ${String(alert.step)}% of your limit - ${read.money('day_pnl_minor')} of ${read.money('limit_minor')}`,
  R2: (_alert, read) => `${read.symbol} ${read.lots('volume_lots_hundredths')} lot opened after the daily limit`,
  R3: (_alert, read) => `${read.symbol} has no stop for ${read.duration('seconds_without_stop')}`,
  R4: (alert, read) => `${read.symbol} ${alert.measured.direction === 'SHORT' ? 'short' : 'long'} risk ${read.money('risk_minor')} is over ${read.money('limit_minor')}`,
  R5: (_alert, read) => `${read.symbol} opened ${read.duration('seconds_after_loss')} after a loss of ${read.money('loss_minor')}`,
  R6: (alert, read) => alert.measured.trades === alert.measured.max_trades_per_day
    ? `trade ${read.count('trades')} of ${read.count('max_trades_per_day')} - the day is over`
    : `trade ${read.count('trades')} today - over your maximum of ${read.count('max_trades_per_day')}`,
  R7: (_alert, read) => `${read.symbol} opened at ${read.clock('local_minute')} outside ${read.clock('allowed_from_minute')}-${read.clock('allowed_to_minute')}`,
  R8: (_alert, read) => `equity is ${read.money('drawdown_minor')} below the peak of ${read.money('peak_balance_minor')}`,
  R9: (_alert, read) => `risk used ${read.money('used_minor')} is over your daily risk budget ${read.money('budget_minor')}`,
  R10: (_alert, read) => `${read.symbol} leg ${read.count('leg_index')} added while an earlier leg is not at break-even`,
  R11: (_alert, read) => `${read.symbol} leg ${read.count('leg_index')} risks ${read.sum('risk_minor', 'exit_cost_minor')} - the formula allows ${read.money('allowed_risk_minor')}`,
  R12: (_alert, read) => `${read.symbol} add ${read.count('adds')} - your maximum is ${read.count('max_adds')}`,
  R13: (_alert, read) => `profit lock - the day is up ${read.money('day_pnl_minor')}. No new entries - move stops to keep ${read.money('lock_level_minor')}`,
  R13a: (_alert, read) => `profit lock - your stops do not keep ${read.money('lock_level_minor')} yet`,
  R13b: (_alert, read) => `${read.symbol} ${read.lots('volume_lots_hundredths')} lot opened after the profit lock`,
  R14: (_alert, read) => `${read.count('open_positions')} open ${read.duration('seconds_left')} before the broker day ends`,
  R15: (_alert, read) => [
    read.has('budget_minor') ? `today - risk budget ${read.money('budget_minor')}` : 'today - prop limits',
    ...(read.has('risk_per_trade_minor') ? [`per trade ${read.money('risk_per_trade_minor')}`] : []),
    ...(read.has('lock_trigger_minor') ? [`profit lock at ${read.money('lock_trigger_minor')} keeps ${read.money('lock_level_minor')}`] : []),
    ...(typeof _alert.measured.prop_open_risk_max_bp === 'number' ? [`open risk limit ${bpText(_alert.measured.prop_open_risk_max_bp)}%`] : []),
    ...(typeof _alert.measured.prop_floating_loss_max_bp === 'number' ? [`floating loss limit ${bpText(_alert.measured.prop_floating_loss_max_bp)}%`] : []),
    ...(typeof _alert.measured.prop_daily_dd_max_bp === 'number' ? [`daily drawdown limit ${bpText(_alert.measured.prop_daily_dd_max_bp)}%`] : []),
    ...(typeof _alert.measured.prop_total_dd_max_bp === 'number' ? [`total drawdown limit ${bpText(_alert.measured.prop_total_dd_max_bp)}%`] : []),
    ...(_alert.measured.in_drawdown === 1 ? ['in drawdown'] : []),
  ].join(' - '),
  R16: (_alert, read) => `${read.symbol} stop moved away from price - ${read.price('from_scaled')} to ${read.price('to_scaled')}`,
  R17: (alert, read) => `${read.symbol} ${read.clock('local_minute')} still to do - ${partsOf(alert.measured.missing).map((part) => R17_PUSH_PARTS[part]).join(' + ')}`,
  // Level 1, so never pushed: here because every rule has its line, and a stored row is never dropped for lacking one.
  R18: (alert, read) => `the day ended ${typeof alert.measured.net_minor === 'number' && alert.measured.net_minor < 0 ? 'down' : 'up'} ${read.money('net_minor')} - ${read.count('alerts')} alerts - ${read.count('without_reason')} trades without a reason`,
  // A look that itself failed names no position (`recording.ts`).
  R19: (alert, read) => (alert.measured.reason === 'recording-failed'
    ? 'automatic recording did not run - open Sync this day'
    : `${read.symbol} ${read.count('position')} was not recorded automatically - open Sync this day`),
  R20: (_alert, read) => `two alternatives of one scenario are open at once (${read.symbol}) - possible hedge or double risk`,
  // Level 1 (5L-C): never pushed. Here because every rule has its line, as R18 does.
  R21: (alert, read) => `no ${String(alert.measured.frame ?? '?')} picture of ${read.symbol} at the ${String(alert.measured.side ?? '?')}`,
  // 5L-D: a high-impact release ahead, at fifteen and at five minutes; its window is level 1, never pushed.
  R22: (alert, read) => `${read.text('currency')} ${read.text('event')} in ${String(alert.step)} min - at ${read.brokerClock('at_broker_unix')} broker time`,
  R23: (_alert, read) => `news window - ${read.text('currency')} ${read.text('event')} at ${read.brokerClock('at_broker_unix')} broker time`,
  R24: (alert, read) => `${read.symbol} ${alert.measured.side === 'bid' ? 'bid' : 'ask'} ${read.price('quote_scaled')} reached your alert at ${read.price('level_scaled')}`,
  // CTX-1: a fill against the day's context, over base x the context weight; and a fill with no context (level 1, never pushed).
  // His words say "structure" since SMB7 ruling 5a (D-934); the measured key stays `context`.
  R25: (alert, read) => `${read.symbol} ${alert.measured.direction === 'SHORT' ? 'short' : 'long'} ${read.lots('volume_lots_hundredths')} lot against the day's ${String(alert.measured.context ?? '?').toLowerCase()} structure - the structure allows ${read.lots('allowed_lots_hundredths')}`,
  R26: (alert, read) => `${read.symbol} ${alert.measured.direction === 'SHORT' ? 'short' : 'long'} opened with no day structure set`,
  // PROP-1: the prop firm's limits, by the state each moved to; the return under 75 % and «unknown» are level 1, never pushed.
  R27: (alert, read) => propSentence('open risk', alert, read, 'open_risk_minor'),
  R28: (alert, read) => propSentence('floating loss', alert, read, 'floating_loss_minor'),
  R29: (alert) => {
    const mood = MoodSchema.safeParse(alert.measured.mood)
    return `mood ${mood.success ? shortMoodName(mood.data, 'en') : '?'} logged - per Q1 the day is over`
  },
  // PROP-2: the prop firm's ceilings, by the state each moved to; the return to normal, «unknown» and R30's frozen
  // start equity are level 1, never pushed.
  R30: (alert, read) => (alert.measured.state === undefined ? `daily drawdown start equity ${read.money('basis_minor')}` : ceilingSentence('prop daily drawdown', alert, read)),
  R31: (alert, read) => ceilingSentence('prop total drawdown', alert, read),
  // RISK-FRAME-1 (D-1207): a symbol's realized loss at the day cap he typed for it.
  R33: (_alert, read) => `${read.symbol}: today's loss ${read.money('loss_minor')} reached its cap ${read.money('cap_minor')} (${read.number('cap_bp', (bp) => `${bpText(bp)}%`)}) - no more sends on ${read.symbol} today`,
}

const CEILING_WHERE: Readonly<Record<string, string>> = { l2: 'at 60% of its limit', l3: 'at 80% of its limit', breach: 'BREACHED' }

/** R30's and R31's line: the drawdown and the limit in money, and the state it moved to. */
function ceilingSentence(what: string, alert: PushAlert, read: ReturnType<typeof figures>): string {
  if (alert.measured.state === 'unknown') return `${what} unknown - a position was open at broker midnight`
  const where = CEILING_WHERE[String(alert.measured.state)] ?? 'back to normal'
  return `${what} ${where} - ${read.money('used_minor')} of ${read.money('limit_minor')}`
}

/** R27's and R28's line: the figure and the limit in money, and the state it moved to. */
function propSentence(what: string, alert: PushAlert, read: ReturnType<typeof figures>, key: string): string {
  if (alert.measured.state === 'unknown') return `${what} unknown - a position has no stop`
  const where = alert.measured.state === 'breach' ? 'over its limit' : alert.measured.state === 'warn' ? 'at 80% of its limit' : 'back under 75% of its limit'
  return `${what} ${where} - ${read.money(key)} of ${read.money('limit_minor')}`
}

const isKnown = (rule: string): rule is RuleId => rule in SENTENCES

export function pushSentence(alert: PushAlert, currency: string): string {
  return pushSafe(`${alert.rule} ${isKnown(alert.rule) ? SENTENCES[alert.rule](alert, figures(alert, currency)) : 'fired'}`)
}

/**
 * **Several alerts as one push** — coalesced, because MetaTrader allows ten pushes a minute (D-396). The highest
 * level leads and names the line; what does not fit in 255 characters is counted, never silently cut: "+2 more".
 */
export function coalesce(alerts: readonly PushAlert[], currency: string): { readonly level: 2 | 3; readonly text: string } {
  const ordered = [...alerts].sort((a, b) => b.level - a.level)
  const level = ordered.some((alert) => alert.level === 3) ? 3 : 2
  const head = `Hamrah L${String(level)}: `
  const sentences = ordered.map((alert) => pushSentence(alert, currency))
  let text = head
  for (const [index, sentence] of sentences.entries()) {
    const left = sentences.length - index - 1
    const more = left > 0 ? ` | +${String(left)} more` : ''
    const joined = `${text}${index > 0 ? ' | ' : ''}${sentence}`
    if (index > 0 && joined.length + more.length > PUSH_TEXT_MAX) return { level, text: `${text} | +${String(left + 1)} more` }
    text = joined
  }
  return { level, text: pushSafe(text) }
}
