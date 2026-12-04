import { z } from 'zod'

/**
 * **The account's three voices** (`account_guard_settings`, migrations 0084 and 0090; DESK-NOTIFY-1, D-1097; ORDER-END-1 part 2,
 * D-1138; his rulings of 2026-11-23 15:23 and 15:25 and of 2026-11-26 14:49) — each its own switch, kept on the server because
 * each must speak while the page is closed:
 *
 *   signal_notice  1: each NEW shadow signal of today raises the journal's desktop window — the signals box's speaker
 *                  (DESK-NOTIFY-1B). Default 0, OFF.
 *   fill_sound     1: a #trade the journal writes from a plan's fill plays the journal's chime with a one-line window —
 *                  Settings → the account → «اعلان‌ها». Default 1, ON.
 *   order_end_sound 1: an order of a plan that ends WITHOUT a fill (its price condition, its time, the day's gate, the journal's
 *                  cancel — never his own) raises a window with its own soft sound and a toast on the day's page — the same
 *                  block, its second row (0090). Default 1, ON.
 *
 * **Apart from `GuardSettingsSchema`, on purpose:** the forms' read and saves stay exactly as they were, so a voice never
 * rides in a form's «ذخیره» and a form's save never writes one back; the Settings registry lists every
 * `GuardSettingsSchema` field as a setting of some block, and `signal_notice` is no Settings block's by his ruling. The
 * stored row (what a backup carries) does hold both (`voiceRowFields`).
 */
export const VOICE_COLUMNS = ['signal_notice', 'fill_sound', 'order_end_sound'] as const
export type VoiceColumn = (typeof VOICE_COLUMNS)[number]

const aSwitch = z.union([z.literal(0), z.literal(1)])

export const voiceFields = { signal_notice: aSwitch, fill_sound: aSwitch, order_end_sound: aSwitch } satisfies Record<VoiceColumn, unknown>

/** Read by an account with no row, by a stored row from before 0084 / 0090, and — as the same values in SQL — by their DEFAULTs. */
export const VOICE_DEFAULTS = { signal_notice: 0, fill_sound: 1, order_end_sound: 1 } as const satisfies Record<VoiceColumn, 0 | 1>

/** A backup from before 0084 (or 0090) restores as the migration leaves a row. */
export const voiceRowFields = {
  signal_notice: voiceFields.signal_notice.default(VOICE_DEFAULTS.signal_notice),
  fill_sound: voiceFields.fill_sound.default(VOICE_DEFAULTS.fill_sound),
  order_end_sound: voiceFields.order_end_sound.default(VOICE_DEFAULTS.order_end_sound),
}

export const VoiceSettingsSchema = z.strictObject(voiceFields)
export type VoiceSettings = z.infer<typeof VoiceSettingsSchema>

/** One press of a speaker: which voice, on or off. The name goes into SQL text, so it is only ever one of `VOICE_COLUMNS`. */
export const VoiceSwitchSchema = z.strictObject({ voice: z.enum(VOICE_COLUMNS), on: z.boolean() })
export type VoiceSwitch = z.infer<typeof VoiceSwitchSchema>
