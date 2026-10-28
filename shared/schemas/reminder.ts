import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **«یادآور» on a #note** (`reminders`, migration 0035; FIELD-1C, owner's brief of 2026-10-18; D-587). The DDL holds
 * the same rules by name. **Since 0047 its owner is a #note or a waiting-list task, exactly one** (WAIT-1, D-787): a
 * task started with «یادآوری در پایان» rings when its minutes are up, through the same pass and channels.
 *
 * pending → fired → done; a ring can be snoozed ten minutes (→ snoozed → fired again); a repeating reminder goes back to
 * pending at its next time. Done ones are kept, and hidden. Never an alert: not in `alert_events`, the day review or a
 * guard count.
 */
export const ReminderRepeatSchema = z.enum(['none', 'daily', 'weekdays'])
export const ReminderStatusSchema = z.enum(['pending', 'fired', 'done', 'snoozed'])
export const ReminderTelegramStateSchema = z.enum(['pending', 'sent', 'failed'])

/** How long «۱۰ دقیقه بعد» snoozes for. */
export const SNOOZE_MINUTES = 10

export const ReminderChannelsSchema = z
  .strictObject({ browser: z.boolean(), telegram: z.boolean() })
  .refine((channels) => channels.browser || channels.telegram, 'at least one channel')

/** What the page sends: when, how often, and where it rings. */
export const ReminderInputSchema = z.strictObject({
  due_at: IsoInstantSchema,
  repeat: ReminderRepeatSchema,
  channels: ReminderChannelsSchema,
})

interface Facts {
  readonly status: string
  readonly snoozed_until: string | null
  readonly fired_at: string | null
  readonly channel_telegram: boolean
  readonly telegram_state: string | null
  readonly telegram_attempts: number
  readonly telegram_next_at: string | null
}

const hasItsFacts = (row: Facts): boolean =>
  (row.status === 'snoozed') === (row.snoozed_until !== null)
  && (row.status !== 'fired' || row.fired_at !== null)
  && (row.channel_telegram || row.telegram_state === null)
  && (row.telegram_state === null ? row.telegram_attempts === 0 && row.telegram_next_at === null
    : row.telegram_state === 'pending' ? row.telegram_next_at !== null
      : row.telegram_state === 'sent' ? row.telegram_attempts >= 1 && row.telegram_next_at === null
        : row.telegram_next_at === null)

export const ReminderSchema = z
  .strictObject({
    id: IdSchema,
    card_id: IdSchema.nullable(),
    // A backup from before 0047 carries no such key: its reminders are all a note's.
    wait_task_id: IdSchema.nullable().default(null),
    due_at: IsoInstantSchema,
    repeat: ReminderRepeatSchema,
    channel_browser: z.boolean(),
    channel_telegram: z.boolean(),
    status: ReminderStatusSchema,
    snoozed_until: IsoInstantSchema.nullable(),
    fired_at: IsoInstantSchema.nullable(),
    late: z.boolean(),
    telegram_state: ReminderTelegramStateSchema.nullable(),
    telegram_attempts: z.int().min(0).max(2),
    telegram_next_at: IsoInstantSchema.nullable(),
    created_at: IsoInstantSchema,
    updated_at: IsoInstantSchema,
  })
  .refine((row) => (row.card_id === null) !== (row.wait_task_id === null), 'a reminder belongs to a note or to a waiting-list task — exactly one')
  .refine((row) => row.channel_browser || row.channel_telegram, 'at least one channel')
  .refine(hasItsFacts, 'a snooze has its time, a ring its time, and Telegram its state only on its channel')

/**
 * A reminder as the page lists it: with its note's account, day and first line — or, for a waiting-list task's, no
 * account and no day (it belongs to no day's page) and the task's title as its line.
 */
export const ReminderViewSchema = z.strictObject({
  reminder: ReminderSchema,
  account_id: IdSchema.nullable(),
  day: LocalDaySchema.nullable(),
  first_line: z.string(),
})

export type ReminderRepeat = z.infer<typeof ReminderRepeatSchema>
export type ReminderStatus = z.infer<typeof ReminderStatusSchema>
export type ReminderInput = z.infer<typeof ReminderInputSchema>
export type Reminder = z.infer<typeof ReminderSchema>
export type ReminderView = z.infer<typeof ReminderViewSchema>
