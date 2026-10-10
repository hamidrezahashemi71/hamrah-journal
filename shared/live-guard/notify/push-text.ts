import { formatMinor } from '../../money.ts'
import type { AlertLevel, Measured } from '../../schemas/alert-event.ts'
import type { RuleId } from '../facts.ts'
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
    count: (key: string): string => number(key, String),
    lots: (key: string): string => number(key, (hundredths) => `${String(Math.trunc(hundredths / 100))}.${pad(hundredths % 100)}`),
    duration: (key: string): string => number(key, (seconds) => (seconds < 60 ? `${String(seconds)} s` : `${String(Math.trunc(seconds / 60))} min`)),
    clock: (key: string): string => number(key, (minute) => `${pad(Math.trunc(minute / 60))}:${pad(minute % 60)}`),
  }
}

type Say = (alert: PushAlert, read: ReturnType<typeof figures>) => string

const SENTENCES: Record<RuleId, Say> = {
  R1: (alert, read) => `daily loss at ${String(alert.step)}% of your limit - ${read.money('day_pnl_minor')} of ${read.money('limit_minor')}`,
  R2: (_alert, read) => `${read.symbol} ${read.lots('volume_lots_hundredths')} lot opened after the daily limit`,
  R3: (_alert, read) => `${read.symbol} has no stop for ${read.duration('seconds_without_stop')}`,
  R4: (alert, read) => `${read.symbol} ${alert.measured.direction === 'SHORT' ? 'short' : 'long'} risk ${read.money('risk_minor')} is over ${read.money('limit_minor')}`,
  R5: (_alert, read) => `${read.symbol} opened ${read.duration('seconds_after_loss')} after a loss of ${read.money('loss_minor')}`,
  R6: (_alert, read) => `trade ${read.count('trades')} today - your maximum is ${read.count('max_trades_per_day')}`,
  R7: (_alert, read) => `${read.symbol} opened at ${read.clock('local_minute')} outside ${read.clock('allowed_from_minute')}-${read.clock('allowed_to_minute')}`,
  R8: (_alert, read) => `equity is ${read.money('drawdown_minor')} below the peak of ${read.money('peak_balance_minor')}`,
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
