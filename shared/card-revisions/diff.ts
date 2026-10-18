import type { Card } from '../schemas/card.ts'
import type { RevisionChange, RevisionValue } from '../schemas/card-revision.ts'
import { INSTANT_FIELDS, JSON_FIELDS, TRACKED_FIELDS, type TrackedField } from './fields.ts'

/**
 * **What a save changed, field by field, after normalisation** (FIELD-1E, D-603) — pure, so the repository's one append
 * helper and the 0037 backfill's oracle read the same rule.
 *
 * Two values are the same when their normal forms are equal:
 * - **text**: line ends as `\n`, both ends trimmed of ASCII spaces, tabs and line ends, and an empty string is no value — so a field he cleared reads «—»
 *   and a field he only re-saved with a trailing space or a Windows line end is not a change;
 * - **integers** (money, prices, volumes, indexes): exactly — `0` and empty are different;
 * - **the instant** (`occurred_at`): the same moment, whatever its offset;
 * - **the JSON columns**: as values, a list's items in sorted order and an object's keys in sorted order — an empty
 *   list or object is no value.
 *
 * What is written into the history is each side **as it was stored**, never its normal form.
 */
export function diffCards(before: Card, after: Card): RevisionChange[] {
  return TRACKED_FIELDS.flatMap((field): RevisionChange[] => {
    const from = before[field] ?? null
    const to = after[field] ?? null
    return normalForm(field, from) === normalForm(field, to) ? [] : [{ field, from: stored(from), to: stored(to) }]
  })
}

/** Revision 0: every watched field that holds a value, from nothing. */
export function initialChanges(card: Card): RevisionChange[] {
  return TRACKED_FIELDS.flatMap((field): RevisionChange[] => {
    const value = card[field] ?? null
    return normalForm(field, value) === null ? [] : [{ field, from: null, to: stored(value) }]
  })
}

/** A string key two equal values share, or null for "no value". */
export function normalForm(field: TrackedField, value: unknown): string | null {
  if (value === null || value === undefined) return null
  if ((JSON_FIELDS as readonly string[]).includes(field)) return canonicalJson(value)
  if (typeof value === 'string') {
    // Trimmed of the four ASCII spaces 0037's backfill trims (`char(32, 9, 10, 13)`), never `String.trim`'s wider set —
    // an NBSP-only text is a value to both, so the backfill and this agree card for card (`data-integrity-reviewer`).
    const text = value.replace(/\r\n?/g, '\n').replace(/^[ \t\n]+|[ \t\n]+$/g, '')
    if (text === '') return null
    // The instant as one moment; an empty one is no value, as every empty text is.
    const at = (INSTANT_FIELDS as readonly string[]).includes(field) ? Date.parse(value) : Number.NaN
    return Number.isNaN(at) ? `s:${text}` : `@${String(at)}`
  }
  return `v:${JSON.stringify(value)}`
}

function canonicalJson(value: unknown): string | null {
  if (Array.isArray(value)) {
    if (value.length === 0) return null
    return JSON.stringify(value.map((item) => JSON.stringify(item)).sort())
  }
  if (typeof value === 'object' && value !== null) {
    const keys = Object.keys(value).sort()
    if (keys.length === 0) return null
    return JSON.stringify(keys.map((key) => [key, (value as Record<string, unknown>)[key]]))
  }
  return JSON.stringify(value)
}

/** A card's value as the history holds it: JSON-safe, and `undefined` as null. */
function stored(value: unknown): RevisionValue {
  return (value ?? null) as RevisionValue
}
