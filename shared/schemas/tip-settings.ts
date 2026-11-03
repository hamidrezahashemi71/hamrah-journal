import { z } from 'zod'

/**
 * **How the mentor's tips speak on this machine** (MENTOR-1B, spec §4–§5, SMB7 item 2) — kept in `<data root>/tips.json`
 * (`server/tips/settings-store.ts`), a preference as the app's language is (`app-language.json`), not journal data: no
 * column, no migration, in no backup; a file missing or unreadable reads as these defaults.
 *
 * - `max_per_day` «حداکثر نکته در روز»: 0–5, 3 — per account and broker day; 0 turns every tip off. The two stop moments
 *   are never refused by it (owner's ruling R5, `shared/tips/reasons.ts`).
 * - `repeat_gap_days` «فاصلهٔ تکرار»: broker days before a lesson may be shown again, 7.
 * - `window_seconds`: how long the rotation's window stays in the screen's corner, 30 (SMB7 item 2).
 * - `desktop`: whether the rotation speaks at all — its window is its only voice.
 *
 * No strength-share setting (scope-warden: the domain's one constant, 67 %) and no Telegram switch: tips reach no phone.
 */
export const TIP_MAX_PER_DAY_MAX = 5

export const TipSettingsSchema = z.strictObject({
  max_per_day: z.int().min(0).max(TIP_MAX_PER_DAY_MAX),
  repeat_gap_days: z.int().min(1).max(30),
  window_seconds: z.int().min(5).max(120),
  desktop: z.boolean(),
})

export type TipSettings = z.infer<typeof TipSettingsSchema>

export const DEFAULT_TIP_SETTINGS: TipSettings = { max_per_day: 3, repeat_gap_days: 7, window_seconds: 30, desktop: true }
