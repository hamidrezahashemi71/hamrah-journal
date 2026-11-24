import { z } from 'zod'

/**
 * **The account's two voices** (`account_guard_settings`, migration 0084; DESK-NOTIFY-1, D-1097; his rulings of 2026-11-23
 * 15:23 and 15:25) — each its own switch, kept on the server because each must speak while the page is closed:
 *
 *   signal_notice  1: each NEW shadow signal of today raises the journal's desktop window — the signals box's speaker
 *                  (DESK-NOTIFY-1B). Default 0, OFF.
 *   fill_sound     1: a #trade the journal writes from a plan's fill plays the journal's chime with a one-line window —
 *                  Settings → the account → «اعلان‌ها». Default 1, ON.
 *
 * **Apart from `GuardSettingsSchema`, on purpose:** the forms' read and saves stay exactly as they were, so a voice never
 * rides in a form's «ذخیره» and a form's save never writes one back; the Settings registry lists every
 * `GuardSettingsSchema` field as a setting of some block, and `signal_notice` is no Settings block's by his ruling. The
 * stored row (what a backup carries) does hold both (`voiceRowFields`).
 */
export const VOICE_COLUMNS = ['signal_notice', 'fill_sound'] as const
export type VoiceColumn = (typeof VOICE_COLUMNS)[number]

const aSwitch = z.union([z.literal(0), z.literal(1)])

export const voiceFields = { signal_notice: aSwitch, fill_sound: aSwitch } satisfies Record<VoiceColumn, unknown>

/** Read by an account with no row, by a stored row from before 0084, and — as the same values in SQL — by 0084's DEFAULTs. */
export const VOICE_DEFAULTS = { signal_notice: 0, fill_sound: 1 } as const satisfies Record<VoiceColumn, 0 | 1>

/** A backup from before 0084 restores as the migration leaves a row. */
export const voiceRowFields = {
  signal_notice: voiceFields.signal_notice.default(VOICE_DEFAULTS.signal_notice),
  fill_sound: voiceFields.fill_sound.default(VOICE_DEFAULTS.fill_sound),
}

export const VoiceSettingsSchema = z.strictObject(voiceFields)
export type VoiceSettings = z.infer<typeof VoiceSettingsSchema>

/** One press of a speaker: which voice, on or off. The name goes into SQL text, so it is only ever one of `VOICE_COLUMNS`. */
export const VoiceSwitchSchema = z.strictObject({ voice: z.enum(VOICE_COLUMNS), on: z.boolean() })
export type VoiceSwitch = z.infer<typeof VoiceSwitchSchema>
