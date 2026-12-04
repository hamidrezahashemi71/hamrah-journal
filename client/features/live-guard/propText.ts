import type { ReactNode } from 'react'

import { bpText, floatingTenths, tenthsOfPercentUp, tenthsText, type PropFigures } from '../../../shared/live-guard/prop.ts'
import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { sentence } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

/**
 * **R27 and R28 as sentences, and R15's prop note** (PROP-1, D-647) — `alertText`'s for these two rules, kept apart so
 * neither file passes the line rule. Pure: the stored `measured` in, the locale's sentence out; a figure that is not
 * there prints as `?`, never as a zero.
 */
type GuardWords = Words<typeof en>

const MISSING = '?'

const numberOf = (measured: Measured, key: string): number | null => {
  const value = measured[key]
  return typeof value === 'number' ? value : null
}

/** «386788801+386788802» as the alert stored it → «386788801 · 386788802». */
const ticketsOf = (measured: Measured): string => (typeof measured.tickets === 'string' && measured.tickets !== '' ? measured.tickets.split('+').join(' · ') : MISSING)

/** A figure as tenths of a percent of the alert's own basis, rounded up — as the strip says it. */
function pctOf(measured: Measured, key: string): string {
  const figure = numberOf(measured, key)
  const basis = numberOf(measured, 'basis_minor')
  const tenths = figure === null || basis === null ? null : tenthsOfPercentUp(figure, basis)
  return tenths === null ? MISSING : tenthsText(tenths)
}

const limitOf = (measured: Measured): string => {
  const bp = numberOf(measured, 'limit_bp')
  return bp === null ? MISSING : bpText(bp)
}

export function r27Text(alert: AlertEvent, words: GuardWords): ReactNode {
  const { measured } = alert
  const said = words.prop.R27
  if (measured.state === 'unknown') {
    const reason = measured.reason
    return reason === 'unpriced' || reason === 'exit-cost' ? said.unknownOther(words.guard.unknown[reason]) : said.unknown(ticketsOf(measured))
  }
  const pct = pctOf(measured, 'open_risk_minor')
  if (measured.state === 'breach') return said.breach(pct, limitOf(measured), ticketsOf(measured))
  if (measured.state === 'warn') return said.warn(pct, limitOf(measured), ticketsOf(measured))
  return said.ok(pct, limitOf(measured))
}

export function r28Text(alert: AlertEvent, words: GuardWords): ReactNode {
  const { measured } = alert
  const said = words.prop.R28
  const pct = pctOf(measured, 'floating_loss_minor')
  if (measured.state === 'breach') return said.breach(pct, limitOf(measured), ticketsOf(measured))
  if (measured.state === 'warn') return said.warn(pct, limitOf(measured), ticketsOf(measured))
  return said.ok(pct, limitOf(measured))
}

/** After R15's sentence: the prop limits in force that day and their basis — none when neither was set. */
export function propLimitsNote(measured: Measured, words: GuardWords): ReactNode[] {
  const risk = numberOf(measured, 'prop_open_risk_max_bp')
  const floating = numberOf(measured, 'prop_floating_loss_max_bp')
  if (risk === null && floating === null) return []
  const parts = [
    ...(risk === null ? [] : [words.prop.openRiskLimit(bpText(risk))]),
    ...(floating === null ? [] : [words.prop.floatingLimit(bpText(floating))]),
  ]
  const basis = measured.prop_basis === 'equity_now' ? words.prop.basis.equity_now : words.prop.basis.balance_sod
  return [words.prop.dayLimits(joined(parts), basis)]
}

/** The parts of one note as one sentence, « · » between them — each part keeps its own isolates (GUARD-BOX-1 C1, D-1139). */
export const joined = (parts: readonly ReactNode[]): ReactNode => sentence(...parts.flatMap((part, index) => (index === 0 ? [part] : [' · ', part])))

/** The strip's figure for a floating P/L: signed, one decimal. */
export function floatingPctText(floatingMinor: number, basisMinor: number): string {
  const tenths = floatingTenths(floatingMinor, basisMinor)
  if (tenths === null) return MISSING
  return `${tenths < 0 ? '−' : tenths > 0 ? '+' : ''}${tenthsText(tenths)}`
}

/**
 * **The strip's prop line** (PROP-1, D-650): «ریسک باز 1.2 % از 2 % · شناور −0.4 % از 2 %» — each limit that is set,
 * its figure as tenths of a percent of the basis, rounded against him; «ریسک باز نامعلوم» while a figure is missing.
 * Null when both limits are off, or the guard has not measured them: then the line is not drawn at all.
 */
export function propStripText(prop: PropFigures | null, words: GuardWords): ReactNode[] | null {
  if (prop === null || (prop.open_risk === null && prop.floating === null)) return null
  const said = words.prop.strip
  const parts: ReactNode[] = []
  if (prop.open_risk !== null) {
    const { used, limit_bp } = prop.open_risk
    const tenths = used.state === 'known' ? tenthsOfPercentUp(used.open_risk_minor, prop.basis_minor) : null
    parts.push(tenths === null ? said.openRiskUnknown : said.openRisk(tenthsText(tenths), bpText(limit_bp)))
  }
  if (prop.floating !== null) parts.push(said.floating(floatingPctText(prop.floating_minor, prop.basis_minor), bpText(prop.floating.limit_bp)))
  return parts
}

