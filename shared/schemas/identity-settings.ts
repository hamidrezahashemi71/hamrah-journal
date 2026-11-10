import { z } from 'zod'

import { NOT_ONE_LINE } from './one-line.ts'
import { LocalDaySchema } from './primitives.ts'

/**
 * **«هویت و چالش» — his identity sentence and the 30-day one-setup challenge** (`account_guard_settings`, migration 0062;
 * SMB7-C, the owner's SMB7 item 8 and his plan-mode rulings R2, R3 of 2026-11-10). Per account (R3, C1), beside the
 * setup list the challenge reads; saved by their own form and route under Settings → «حساب», naming only their own
 * columns — the pattern of the plan-build rules (D-668).
 *
 *   identity_text          one Identity-B-style sentence he writes once — shown at the start of «آیین پیش‌بازار» and
 *                          atop «آمار». Null until he writes it (then both places invite him to, never block)
 *   setup_challenge_from   the day he switched the challenge on; null is off (the default). It runs 30 calendar days from
 *                          it and never resets (R2) — `shared/routine/challenge.ts`
 */
export const IDENTITY_MAX = 200

/** `identity_text_is_one_line`: 1–200 characters, one line, no space at either end. */
export const IdentityTextSchema = z
  .string()
  .refine((text) => { const length = Array.from(text).length; return length >= 1 && length <= IDENTITY_MAX }, `expected 1 to ${String(IDENTITY_MAX)} characters`)
  .refine((text) => text === text.trim() && !NOT_ONE_LINE.test(text), 'expected one line with no space at either end')

export const identityFields = {
  identity_text: IdentityTextSchema.nullable(),
  setup_challenge_from: LocalDaySchema.nullable(),
}

/** Neither, until he says — and, as the same NULLs in SQL, 0062's DEFAULTs. */
export const IDENTITY_DEFAULTS = { identity_text: null, setup_challenge_from: null } as const satisfies Record<keyof typeof identityFields, unknown>

/** A stored row that predates 0062 restores as the migration would have left it. */
export const identityRowFields = {
  identity_text: identityFields.identity_text.default(IDENTITY_DEFAULTS.identity_text),
  setup_challenge_from: identityFields.setup_challenge_from.default(IDENTITY_DEFAULTS.setup_challenge_from),
}

export const IdentitySettingsSchema = z.strictObject(identityFields)
export type IdentitySettings = z.infer<typeof IdentitySettingsSchema>
