import type { ReactNode } from 'react'

import { bpText, tenthsOfPercentUp, tenthsText } from '../../../shared/live-guard/prop.ts'
import { BASIS_SUBJECT, type PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { sentence } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'
import { joined } from './propText.ts'

/**
 * **R30 and R31 as sentences, R15's ceilings note, and the strip's ceilings** (PROP-2, D-676) — `alertText`'s for these
 * two rules, kept apart as `propText.ts` is for R27 and R28. Pure: the stored `measured` in, the locale's sentence out; a
 * figure that is not there prints as `?`, never as a zero.
 */
type GuardWords = Words<typeof en>

const MISSING = '?'

const numberOf = (measured: Measured, key: string): number | null => {
  const value = measured[key]
  return typeof value === 'number' ? value : null
}

/** A drawdown as tenths of a percent of its own base, rounded up — never in his favour — as the strip says it. */
const pctText = (usedMinor: number | null, baseMinor: number | null): string => {
  const tenths = usedMinor === null || baseMinor === null ? null : tenthsOfPercentUp(usedMinor, baseMinor)
  return tenths === null ? MISSING : tenthsText(tenths)
}

function stateText(said: GuardWords['ceiling']['R31'], measured: Measured): ReactNode {
  const pct = pctText(numberOf(measured, 'used_minor'), numberOf(measured, 'base_minor'))
  const bp = numberOf(measured, 'limit_bp')
  const limit = bp === null ? MISSING : bpText(bp)
  if (measured.state === 'breach') return said.breach(pct, limit)
  if (measured.state === 'l3') return said.l3(pct, limit)
  if (measured.state === 'l2') return said.l2(pct, limit)
  return said.ok(pct, limit)
}

export function r30Text(alert: AlertEvent, words: GuardWords, money: (key: string) => string): ReactNode {
  const said = words.ceiling.R30
  if (alert.subject === BASIS_SUBJECT) return said.basis(money('basis_minor'))
  if (alert.measured.state === 'unknown') return said.unknown
  return stateText(said, alert.measured)
}

export function r31Text(alert: AlertEvent, words: GuardWords): ReactNode {
  return stateText(words.ceiling.R31, alert.measured)
}

/** After R15's sentence: the firm's ceilings in force that day — none when neither was set. */
export function ceilingLimitsNote(measured: Measured, words: GuardWords): ReactNode[] {
  const said = words.ceiling
  const daily = numberOf(measured, 'prop_daily_dd_max_bp')
  const total = numberOf(measured, 'prop_total_dd_max_bp')
  const parts = [
    ...(daily === null ? [] : [said.dailyLimit(bpText(daily), measured.prop_daily_dd_basis === 'balance_sod' ? said.basis.balance_sod : said.basis.equity_sod)]),
    ...(total === null ? [] : [said.totalLimit(bpText(total), measured.prop_total_dd_mode === 'trailing' ? said.mode.trailing : said.mode.static)]),
  ]
  return parts.length === 0 ? [] : [sentence(joined(parts), '.')]
}

/**
 * **The strip's ceilings** (PROP-2, D-676): «افت روزانه 1.2 % از 5 % · افت کل 0.4 % از 12 %» — each ceiling that is
 * set, its drawdown as tenths of a percent of its own base, rounded against him; «افت روزانه نامعلوم» while the day's
 * start equity cannot be known. Null when both are off, or the guard has not measured them: no line at all then.
 */
export function ceilingStripText(drawdown: PropDrawdown | null | undefined, words: GuardWords): ReactNode[] | null {
  if (drawdown === null || drawdown === undefined || (drawdown.daily === null && drawdown.total === null)) return null
  const said = words.ceiling.strip
  const parts: ReactNode[] = []
  if (drawdown.daily !== null) {
    const { ceiling, limit_bp } = drawdown.daily
    parts.push(ceiling === null ? said.dailyUnknown : said.daily(pctText(ceiling.used_minor, ceiling.base_minor), bpText(limit_bp)))
  }
  if (drawdown.total !== null) parts.push(said.total(pctText(drawdown.total.used_minor, drawdown.total.base_minor), bpText(drawdown.total.limit_bp)))
  return parts
}
