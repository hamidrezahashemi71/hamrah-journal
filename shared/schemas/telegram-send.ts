import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **What became of an alert sent to Telegram** (`telegram_sends`, migration 0032; 5L-D part C, D-553). The token is
 * never here: it lives in `data/secrets/` alone. The DDL holds the same rules by name.
 *
 * pending → sent, or → failed after two tries. A failed first try is retried once, ten seconds later.
 */
export const TelegramSendStateSchema = z.enum(['pending', 'sent', 'failed'])

interface Facts { readonly state: string; readonly attempts: number; readonly next_at: string | null; readonly error: string | null }

const stateHasItsFacts = (send: Facts): boolean =>
  send.state === 'pending' ? send.next_at !== null && send.error === null
    : send.state === 'sent' ? send.attempts >= 1 && send.next_at === null && send.error === null
      : send.attempts === 2 && send.next_at === null && send.error !== null

export const TelegramSendSchema = z
  .strictObject({
    alert_id: IdSchema,
    state: TelegramSendStateSchema,
    attempts: z.int().min(0).max(2),
    next_at: IsoInstantSchema.nullable(),
    error: z.string().min(1).max(200).nullable(),
    updated_at: IsoInstantSchema,
  })
  .refine(stateHasItsFacts, 'a pending send has its next time, a sent one was tried, and only a failed one — tried twice — has a reason')

export type TelegramSend = z.infer<typeof TelegramSendSchema>
