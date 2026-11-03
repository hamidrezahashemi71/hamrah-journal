import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { TipReason } from '../../../shared/lessons/triggers.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Lesson, LessonImpression } from '../../../shared/schemas/lesson.ts'
import { tipEventsOf } from '../../../shared/tips/events.ts'
import { isFirstTip, isOpenTradeTip } from '../../../shared/tips/seed-tips.ts'
import { makeResultCard, makeTradeCard } from '../../test-support/fixtures.ts'
import { parseLessonFiles } from '../lessons/parse-import.ts'
import { firedToday, momentsToAsk } from './fired.ts'
import { rotationDueAtMs } from './rotation.ts'
import { selectTip, type Position } from './select-tip.ts'
import { ACCOUNT, at, DAY, lessonId, state } from '../../test-support/tips.ts'

/**
 * **The owner check: 2026-10-20 replayed** (MENTOR-1B brief, as amended by the owner's override of 2026-11-02) — the
 * FeneFX day that closed the cup, through the real seed library (the importer's own reading of both seed files, every
 * lesson made ACTIVE as he would) and the engine's pure parts, minute by minute.
 *
 * The day, from `reviews/JOURNAL_REVIEW_FENEFX_96938.md` and the AI-1C / GREEN-1 fixtures: GREEDY logged at 13:59; a
 * first trade at 15:00 with no plan, stopped at 15:16 for −1180.87; a second at 15:21 from the 15:15 plan; a third at
 * 16:32. **Modelled here, being in neither source**: his first open of the journal at 09:30, the second trade's stop at
 * 15:48 for −500.00, the third's at 16:50, and a daily budget of 2142.00 (10-19's). T2 was shown on 10-19, so the
 * first-tip rule is behind the day. Settings are the defaults.
 */
const ROOT = join(import.meta.dirname, '../../..')
const SEED_FILES = ['spec-seeds.md', 'smb-7-mistakes.md'].map((name) => ({ name, text: readFileSync(join(ROOT, 'shared/lessons/seeds', name), 'utf8') }))

function seedLibrary(): Lesson[] {
  const read = parseLessonFiles(SEED_FILES)
  if (!read.ok) throw new Error('the seed files must parse')
  return read.lessons.map((seed, index) => ({
    id: lessonId(index + 1), account_id: null, text_fa: seed.text_fa, detail_fa: seed.detail_fa, source_kind: seed.source_kind, mentor: seed.mentor,
    source_ref: seed.source_ref, from_card_id: null, from_day_review: null, triggers: [...seed.triggers], polarity: seed.polarity, pinned: false,
    status: 'ACTIVE', created_at: '2026-10-01T09:00:00+03:30', updated_at: '2026-10-01T09:00:00+03:30', deleted_at: null,
  }))
}

const LIBRARY = seedLibrary()
const T2 = LIBRARY.find(isFirstTip)
const T10 = LIBRARY.find(isOpenTradeTip)
const BUDGET_MINOR = 214_200

interface Shown { readonly clock: string; readonly reason: TipReason; readonly lesson: Lesson; readonly position: Position }

/** The day, minute by minute: its events, then a look of the page, then the rotation's turn. */
function replay(maxPerDay = 3): { readonly shown: Shown[]; readonly dropped: ReadonlySet<string>; readonly impressionsAt: (clock: string) => LessonImpression[] } {
  const settings = { max_per_day: maxPerDay, repeat_gap_days: 7 }
  const impressions: LessonImpression[] = [{
    id: '22222222-0000-4000-8000-000000000001', lesson_id: T2?.id ?? '', account_id: ACCOUNT, broker_day: '2026-10-19', slot: 'TOAST', trigger_code: 'ROTATION',
    shown_at: '2026-10-19T10:00:00+03:30', response: null, responded_at: null,
  }]
  const shown: Shown[] = []
  const dropped = new Set<string>()
  const cards: Card[] = []
  let open = 0
  let usedMinor = 0
  let mood = false
  const trade = (clock: string, ticket: number, plan: string | null): Card => makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T${clock}:00+03:30`, mt5_ticket: `POSITION:${String(ticket)}`, from_plan_card_id: plan })
  const close = (clock: string, of: Card, lossMinor: number): Card => makeResultCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T${clock}:00+03:30`, settles_card_id: of.id, loss_minor: lossMinor })
  const PLAN_ID = '33333333-0000-4000-8000-000000000001'
  const events: Record<string, () => void> = {
    '13:59': () => { mood = true },
    '15:00': () => { cards.push(trade('15:00', 1001, null)); open = 1; usedMinor = 118_087 },
    '15:16': () => { cards.push(close('15:16', cards[0] as Card, 118_087)); open = 0 },
    '15:21': () => { cards.push(trade('15:21', 1002, PLAN_ID)); open = 1; usedMinor = 168_087 },
    '15:48': () => { cards.push(close('15:48', cards[2] as Card, 50_000)); open = 0 },
    '16:32': () => { cards.push(trade('16:32', 1003, null)); open = 1; usedMinor = 190_000 },
    '16:50': () => { cards.push(close('16:50', cards[4] as Card, 21_913)); open = 0 },
  }
  const record = (clock: string, reason: TipReason, position: Position): void => {
    const choice = selectTip(state(reason, { position, settings }), LIBRARY, impressions, at(clock))
    if (choice === null) return
    impressions.push({
      id: `22222222-0000-4000-8000-${String(impressions.length + 1).padStart(12, '0')}`, lesson_id: choice.lesson.id, account_id: ACCOUNT, broker_day: DAY,
      slot: choice.slot, trigger_code: reason, shown_at: `${DAY}T${clock}:00+03:30`, response: null, responded_at: null,
    })
    shown.push({ clock, reason, lesson: choice.lesson, position })
  }
  const firstLookAtMs = at('09:30').getTime()
  for (let minute = 9 * 60 + 30; minute <= 17 * 60 + 10; minute += 1) {
    const clock = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
    events[clock]?.()
    const position: Position = open > 0 ? 'OPEN' : 'FLAT'
    const fired = firedToday({ events: tipEventsOf(cards), moodGateOpen: mood, budget: { used_minor: usedMinor, budget_minor: BUDGET_MINOR }, trades: null, firstLook: clock === '09:30' })
    const moments = momentsToAsk(fired, position, { dropped, shownToday: new Set(shown.map((one) => one.reason)) })
    for (const code of moments.drop) dropped.add(code)
    for (const reason of moments.ask) record(clock, reason, position)
    const rotations = shown.filter((one) => one.reason === 'ROTATION')
    const due = rotationDueAtMs({ accountId: ACCOUNT, brokerDay: DAY, firstLookAtMs, shownToday: rotations.length, lastShownAtMs: rotations.length === 0 ? null : at(rotations.at(-1)?.clock ?? '09:30').getTime() })
    if (due !== null && at(clock).getTime() >= due) record(clock, 'ROTATION', position)
  }
  return { shown, dropped, impressionsAt: (clock) => impressions.filter((row) => Date.parse(row.shown_at) <= at(clock).getTime()) }
}

describe('2026-10-20 replayed through the tip engine (the owner check, as amended)', () => {
  it('finds T2 and T10 in the real seed library', () => {
    expect(T2?.text_fa).toBe('در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.')
    expect(T10?.detail_fa?.startsWith('Make it stop me out.')).toBe(true)
  })

  const day = replay()

  it('fires MOOD_END_OF_DAY once GREEDY is logged, AFTER_LOSS at the first loss, SECOND_LOSS_TODAY at the second', () => {
    const moments = day.shown.filter((one) => one.reason !== 'ROTATION' && one.reason !== 'PRE_SESSION').map((one) => `${one.clock} ${one.reason}`)
    expect(moments).toEqual(['13:59 MOOD_END_OF_DAY', '15:16 AFTER_LOSS', '15:48 SECOND_LOSS_TODAY'])
  })

  it('shows no moment of the day while a position is open — the ones that fired then are dropped, not queued', () => {
    expect(day.shown.filter((one) => one.reason !== 'ROTATION' && one.position === 'OPEN')).toEqual([])
    expect([...day.dropped].sort()).toEqual(['NEAR_DAILY_CAP', 'NO_PLAN_TRADE'])
  })

  it('opens the day with his PRE_SESSION tip and one rotation tip, then the rotation leaves the last tip to a moment (R7)', () => {
    const calm = day.shown.filter((one) => one.reason === 'ROTATION' || one.reason === 'PRE_SESSION')
    expect(calm.map((one) => one.reason)).toEqual(['PRE_SESSION', 'ROTATION'])
    expect(calm[0]?.clock).toBe('09:30')
    const rotation = calm[1]?.clock ?? ''
    expect(rotation >= '09:35' && rotation <= '10:00').toBe(true)
  })

  it('answers the losses with what he does when he does it right — STRENGTH lessons tagged for them', () => {
    for (const reason of ['AFTER_LOSS', 'SECOND_LOSS_TODAY'] as const) {
      const tip = day.shown.find((one) => one.reason === reason)
      expect(tip?.lesson.polarity).toBe('STRENGTH')
      expect(tip?.lesson.triggers).toContain(reason)
    }
  })

  it('would lead the rotation with T10 while the first trade is open, were there room under the cap (R6)', () => {
    const roomy = { max_per_day: 5, repeat_gap_days: 7 }
    const choice = selectTip(state('ROTATION', { position: 'OPEN', settings: roomy }), LIBRARY, day.impressionsAt('15:05'), at('15:05'))
    expect(choice?.lesson.id).toBe(T10?.id)
  })

  it('is the same day twice — the engine is deterministic', () => {
    const again = replay()
    expect(again.shown.map((one) => `${one.clock} ${one.reason} ${one.lesson.id}`)).toEqual(day.shown.map((one) => `${one.clock} ${one.reason} ${one.lesson.id}`))
  })
})
