import { z } from 'zod'

import { LocalDaySchema } from '../schemas/primitives.ts'

/**
 * **The Console key, as he types it in Settings → «حساب»** (AI-1A, owner's inputs of 2026-10-28, D-795). One key for the
 * journal, stored in `secrets/anthropic.json` with the date the Console says it expires — never in the database, a
 * backup, an export or an answer to the page, which sees only whether one is set, its last four characters and the
 * days left.
 *
 * **The journal is not the authority on a key's format — Anthropic is** (AI-1B item 00, D-804): the prefix and any
 * run of non-space characters. A real Console key was refused by the narrower `[A-Za-z0-9_-]` set; a key that reads
 * here and is still wrong is the API's 401 to judge, said in plain Farsi («کلید نامعتبر یا منقضی»).
 */
export const AI_KEY = /^sk-ant-\S{20,300}$/

export const AiKeyInputSchema = z.strictObject({
  key: z.string().trim().regex(AI_KEY),
  /** From the Console, as he reads it there: the last day the key works. */
  expires_on: LocalDaySchema,
})
export type AiKeyInput = z.infer<typeof AiKeyInputSchema>

/** `PUT /api/ai/key`'s error when `data/secrets/` refused the write — the form's «ذخیره در secrets ناموفق». */
export const AI_KEY_WRITE_FAILED = 'SECRETS_WRITE'

/** What the page is told — never the key. */
export type AiKeyStatus =
  | { readonly set: false }
  | { readonly set: true; readonly last4: string; readonly expires_on: string; readonly days_left: number }

/** From this many days out, the box says when the key expires (his «کلید ۷ روز دیگر منقضی می‌شود»). */
export const AI_KEY_WARN_DAYS = 7

/**
 * Whole days from his local `today` to `expires_on`, both `YYYY-MM-DD`: 0 on the last day it works, negative once it
 * has expired. Calendar days by UTC midnight of each date — no clock and no offset enters (rule 3).
 */
export function daysLeft(today: string, expiresOn: string): number {
  return Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}
