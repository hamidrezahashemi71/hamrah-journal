import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { MutedToday } from '../../../shared/schemas/telegram-prefs.ts'

/**
 * Whether this alert's rule and subject are muted for **its own** broker day — the only day a mute counts for (D-585). A
 * local day can hold two broker days, so a mute of one must not draw the other's lines as muted (`data-integrity-reviewer`).
 */
export const isMuted = (muted: readonly MutedToday[], alert: Pick<AlertEvent, 'broker_day' | 'rule' | 'subject'>): boolean =>
  muted.some((one) => one.broker_day === alert.broker_day && one.rule === alert.rule && one.subject === alert.subject)
