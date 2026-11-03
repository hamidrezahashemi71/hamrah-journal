import type { TipReason } from '../../shared/lessons/triggers.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Lesson, LessonImpression } from '../../shared/schemas/lesson.ts'
import { DEFAULT_TIP_SETTINGS } from '../../shared/schemas/tip-settings.ts'
import type { TipState } from '../domain/tips/select-tip.ts'

/** Fixtures for the tip engine's tests: lessons and impressions by number, so a test reads its own ids' order. */
export const ACCOUNT = '000acc00-0000-4000-8000-000000000001'
export const OTHER_ACCOUNT = '000acc00-0000-4000-8000-000000000002'
export const DAY = '2026-10-20'

export const lessonId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export function lesson(n: number, overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: lessonId(n), account_id: null, text_fa: `درس ${String(n)}`, detail_fa: null, source_kind: 'MENTOR', mentor: 'Brooks', source_ref: null,
    from_card_id: null, from_day_review: null, triggers: [], polarity: 'WEAKNESS', pinned: false, status: 'ACTIVE',
    created_at: '2026-10-01T09:00:00+03:30', updated_at: '2026-10-01T09:00:00+03:30', deleted_at: null, ...overrides,
  }
}

/** The seed's T2 and T10 by their source line (`seed-tips.ts`). */
export const T2_SOURCE = 'MENTOR_NOTES_SMB_7mistakes.md · T2 · WARN'
export const T10_SOURCE = 'MENTOR_NOTES_SMB_7mistakes.md · T10 · WARN'

let impressionSequence = 0

/** One showing of lesson `n` on `day` at the clock `hh:mm` (+03:30). */
export function shown(n: number, day: string, clock: string, overrides: Partial<LessonImpression> = {}): LessonImpression {
  impressionSequence += 1
  return {
    id: `11111111-0000-4000-8000-${String(impressionSequence).padStart(12, '0')}`, lesson_id: lessonId(n), account_id: ACCOUNT, broker_day: day,
    slot: 'TOAST', trigger_code: 'ROTATION', shown_at: `${day}T${clock}:00+03:30`, response: null, responded_at: null, ...overrides,
  }
}

/** A tip shown long ago on another account — so "no tip was ever shown" (T2 first) is behind the test. */
export const LONG_AGO = (): LessonImpression => shown(999, '2026-01-05', '10:00', { account_id: OTHER_ACCOUNT })

export const at = (clock: string, day = DAY): Date => new Date(`${day}T${clock}:00+03:30`)

export function state(reason: TipReason, overrides: Partial<TipState> = {}): TipState {
  return {
    accountId: ACCOUNT, brokerDay: DAY, reason, position: 'FLAT',
    settings: { max_per_day: DEFAULT_TIP_SETTINGS.max_per_day, repeat_gap_days: DEFAULT_TIP_SETTINGS.repeat_gap_days }, ...overrides,
  }
}

/** A guard watching `accountId` with `openPositions` open — every other field "not measured". */
export function watching(accountId: string, openPositions: number | undefined, overrides: Partial<Extract<GuardStatus, { state: 'watching' }>> = {}): GuardStatus {
  return {
    state: 'watching', account_id: accountId, login: 96_938, at: `${DAY}T08:00:00+03:30`, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [],
    no_recorder: [], budget: null, sizing: null, prop: null, trades: null, recorded_at: null, moves_at: null, day_pnl_minor: null,
    balance_at_day_start_minor: null, reader: 'never', calendar: 'none', price_unjudged: [], weights: { news_active: null, drawdown_active: null },
    ...(openPositions === undefined ? {} : { open_positions: openPositions }), ...overrides,
  }
}
