import { INSTANT_FIELDS, JSON_FIELDS, PLAN_CLOSURE_FIELD } from '../../../shared/card-revisions/fields.ts'
import { PLAN_OPEN_LABEL, revisionFieldLabel, revisionValueLabel } from '../../../shared/card-revisions/labels.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import type { RevisionChange, RevisionValue } from '../../../shared/schemas/card-revision.ts'
import { localDateTime } from '../../../shared/time.ts'
import type { Language } from '../../app/language.ts'

/**
 * **A line of a card's history, as words** (FIELD-1E, D-606) — pure, so the accordion's rules are tested without a
 * render: the field's own label, each side as the card shows such a value, «—» for an empty side, and long text cut at
 * 120 characters with «…», the whole of it kept for the tooltip.
 */
export const LONG_TEXT = 120
export const EMPTY_SIDE = '—'
export const CUT = '…'

/** What a value needs from around it: its symbol's price scale, and a setup's name. */
export interface ValueContext {
  readonly priceScale: number | null
  readonly setupName: (id: string) => string | null
  readonly language: Language
}

export interface SideText {
  /** As shown — cut to 120 characters. */
  readonly shown: string
  /** The whole of it, for the tooltip; null when nothing was cut. */
  readonly full: string | null
}

export interface ChangeLine {
  readonly field: string
  readonly label: string
  readonly from: SideText
  readonly to: SideText
}

export function changeLine(change: RevisionChange, kind: CardKindId, context: ValueContext): ChangeLine {
  return {
    field: change.field,
    label: revisionFieldLabel(change.field, kind, context.language),
    from: cut(valueText(change.field, change.from, context)),
    to: cut(valueText(change.field, change.to, context)),
  }
}

/**
 * A value as the card would show it, read from its column's name — the conventions every column already keeps
 * (`_minor` money, `_price_scaled` a price at the symbol's scale, `_hundredths` two decimals). Anything else is its text.
 */
export function valueText(field: string, value: RevisionValue, context: ValueContext): string {
  // A plan with no closure is open — said so, not «—» (owner's answer to Q3).
  if (field === PLAN_CLOSURE_FIELD && value === null) return PLAN_OPEN_LABEL[context.language]
  if (value === null || value === '') return EMPTY_SIDE
  if (typeof value === 'number') {
    if (field.endsWith('_minor')) return formatMinor(value)
    if (field.endsWith('_price_scaled')) return context.priceScale === null ? String(value) : formatScaled(value, context.priceScale)
    if (field.endsWith('_hundredths')) return formatScaled(value, 100)
    if (field === 'risk_pct_bp') return `${formatScaled(value, 100)}%`
    return String(value)
  }
  if (typeof value === 'string') {
    if ((INSTANT_FIELDS as readonly string[]).includes(field)) return localDateTime(value)
    if (field === 'setup_id') return context.setupName(value) ?? value
    const named = revisionValueLabel(field, value, context.language)
    if (named !== null) return named
    return value.replace(/\r\n?/g, '\n').trim() === '' ? EMPTY_SIDE : value
  }
  if ((JSON_FIELDS as readonly string[]).includes(field) && Array.isArray(value)) return value.map(itemText).join(context.language === 'fa' ? '، ' : ', ')
  if (typeof value === 'boolean') return String(value)
  // A checklist's answers: each item and its answer, in the order the card holds them.
  if (typeof value === 'object' && !Array.isArray(value)) return Object.entries(value).map(([key, answer]) => `${key}: ${itemText(answer)}`).join(', ')
  return JSON.stringify(value)
}

/** One item of a list, or one answer of a checklist: its text, or its JSON. */
function itemText(item: RevisionValue | undefined): string {
  return typeof item === 'string' ? item : JSON.stringify(item ?? null)
}

export function cut(text: string): SideText {
  const chars = Array.from(text)
  return chars.length <= LONG_TEXT ? { shown: text, full: null } : { shown: `${chars.slice(0, LONG_TEXT).join('')}${CUT}`, full: text }
}

/**
 * **When a save happened, as its line says it** — his clock's day and time, or the time alone while a random SIM day
 * is played (owner's ruling 2026-10-27, §86: HH:MM only under the veil; exports and the day review unchanged).
 */
export function revisionStamp(at: string, veiled: boolean): string {
  const shown = localDateTime(at)
  return veiled ? shown.slice(11) : shown
}
