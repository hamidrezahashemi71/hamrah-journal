import type { ZodObject } from 'zod'

import { TimeframeSchema, type Timeframe } from '../../../shared/schemas/primitives.ts'

/**
 * Client-side validation for a card, taken from the schemas rather than written a second time.
 *
 * Each kind's payload schema already says exactly which columns belong to it and what they may
 * hold — that is D-015, and it is what the row schema and the DB CHECK constraints are both
 * derived from. A form that restated any of it would be a third copy of the same rules, drifting
 * from the other two the first time a field changes.
 *
 * So a `Form` hands its candidate payload to its own definition's `schema` and renders whatever
 * comes back. A fifth card kind gets validated for free, with no edit here (ARCHITECTURE.md §3).
 *
 * The server validates again regardless — this is the message that arrives first, not the
 * guarantee. The guarantee is `CardSchema` and the CHECK constraints (D-020, D-025).
 */

/**
 * Where an issue that belongs to no single field lands.
 *
 * The payload schemas are `strictObject`, and Zod reports an unrecognised key against the object
 * rather than against a field. That can only happen when a Form sends a column its kind does not
 * declare — a defect, and one that would otherwise be swallowed silently.
 */
export const FORM_LEVEL = ''

/**
 * The first message per field, keyed by field name. Empty when the payload is valid.
 *
 * First rather than all: a field shows one thing wrong with it at a time, which is what the
 * `Field` primitive has room for and what someone fixing it can act on.
 */
export function fieldErrors(schema: ZodObject, payload: unknown): Record<string, string> {
  const result = schema.safeParse(payload)
  if (result.success) return {}

  const errors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const [field] = issue.path
    const key = typeof field === 'string' ? field : FORM_LEVEL
    errors[key] ??= issue.message
  }

  return errors
}

/**
 * A timeframe restored from a draft, or null.
 *
 * Drafts are stored as flat strings so that nothing central has to know a kind's field types — but
 * that means a value read back out of `localStorage` is untrusted input, exactly like a row read
 * out of SQLite (D-019). An edited or stale draft claiming `timeframe: "H7"` must become null
 * here, not be set into state and then refused by the server.
 */
export function asTimeframe(value: string | undefined): Timeframe | null {
  const parsed = TimeframeSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
