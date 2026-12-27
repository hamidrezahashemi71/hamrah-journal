import { formatMinor } from '../money.ts'
import { brokerClockOf } from '../plan-cancel.ts'
import { formatScaled } from '../price.ts'
import type { RevisionValue } from '../schemas/card-revision.ts'
import type { FlatValue } from '../schemas/live-event.ts'
import { localDateTime } from '../time.ts'
import { INSTANT_FIELDS, JSON_FIELDS, PLAN_CLOSURE_FIELD, PLAN_EXTENDED_FIELD } from './fields.ts'
import { PLAN_OPEN_LABEL, revisionValueLabel, type LabelLanguage } from './labels.ts'

/**
 * **A value of a card's history, as words** (FIELD-1E, D-606) — moved here from `client/features/card-history/lines.ts`
 * (LIVE-1) when `day.md` came to write a #live's event with its values: the card's accordion, the #live card and the
 * export say a value one way. «—» for an empty side.
 */
export const EMPTY_SIDE = '—'

/** What a value needs from around it: its symbol's price scale, and a setup's name. */
export interface ValueContext {
  readonly priceScale: number | null
  readonly setupName: (id: string) => string | null
  readonly language: LabelLanguage
}

/**
 * A value as the card would show it, read from its column's name — the conventions every column already keeps
 * (`_minor` money, `_price_scaled` a price at the symbol's scale, `_hundredths` two decimals). Anything else is its text.
 */
export function valueText(field: string, value: RevisionValue | FlatValue, context: ValueContext): string {
  // A plan with no closure is open — said so, not «—» (owner's answer to Q3).
  if (field === PLAN_CLOSURE_FIELD && value === null) return PLAN_OPEN_LABEL[context.language]
  if (value === null || value === '') return EMPTY_SIDE
  if (typeof value === 'number') {
    if (field.endsWith('_minor')) return formatMinor(value)
    // The invalidation's level is a price too (PLAN-CANCEL-1A: tracked since 0079), though its name says level.
    if (field.endsWith('_price_scaled') || field === 'invalidation_level_scaled') return context.priceScale === null ? String(value) : formatScaled(value, context.priceScale)
    // «ساعت انقضا»: a minute of the broker's day, as the send dialog writes it — HH:MM (0079).
    if (field === 'plan_expiry_broker_minute' || field === PLAN_EXTENDED_FIELD) return brokerClockOf(value)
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
function itemText(item: RevisionValue | FlatValue | undefined): string {
  return typeof item === 'string' ? item : JSON.stringify(item ?? null)
}
