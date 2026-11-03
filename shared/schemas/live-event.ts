import type { CardImage } from './card-image.ts'
import type { RevisionImage, RevisionValue } from './card-revision.ts'

/**
 * **What a #live card was born from** (LIVE-1) — its trade's revision as the day read hands it to the card and `day.md`
 * writes it (`server/http/live-events.ts`). The text he added is the #live's own `body`, so `changes` holds the rest:
 *
 * - `changes`: the other fields his save changed on the trade, `from → to`, as the history holds them;
 * - `images`: what that save pasted which the trade still holds, in the order pasted; `removed`: the ones he has deleted
 *   from the trade since — their files are gone (rule 5), so their names are what is left;
 * - `trade`: when, on which day and on which symbol its trade was taken — a #live of a position held overnight is filed
 *   on its own day, where its trade is not drawn above it; the symbol prices its values.
 */
export interface LiveEvent {
  readonly at: string
  readonly changes: readonly LiveChange[]
  readonly images: readonly CardImage[]
  readonly removed: readonly RevisionImage[]
  readonly trade: { readonly id: string; readonly day: string; readonly occurred_at: string; readonly symbol: string | null } | null
}

type Scalar = string | number | boolean | null

/**
 * **A column's value, as flat as a column's value is** — a scalar, or one of 0023's two JSON columns: a list of words
 * (mistake tags) or a flat object (checklist answers). Typed so, rather than as the history's open JSON, because the
 * day read's response type is what the typed client walks, and an open recursive type took it past TypeScript's
 * instantiation depth (TS2589, as D-608 met). Anything deeper — none exists — crosses as its JSON text.
 */
export type FlatValue = Scalar | readonly Scalar[] | Readonly<Record<string, Scalar>>

export interface LiveChange {
  readonly field: string
  readonly from: FlatValue
  readonly to: FlatValue
}

const isScalar = (value: unknown): value is Scalar => value === null || ['string', 'number', 'boolean'].includes(typeof value)
const allScalars = (list: readonly unknown[]): list is readonly Scalar[] => list.every(isScalar)
const flatObject = (object: object): object is Readonly<Record<string, Scalar>> => Object.values(object).every(isScalar)

export function flatValue(value: RevisionValue): FlatValue {
  if (isScalar(value)) return value
  if (Array.isArray(value)) return allScalars(value) ? value : JSON.stringify(value)
  return flatObject(value) ? value : JSON.stringify(value)
}
