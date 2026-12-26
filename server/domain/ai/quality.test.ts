import { describe, expect, it } from 'vitest'

import { QUALITY_ITEMS_MAX } from '../../../shared/ai/quality.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import { judgeQualityAnswer } from './quality-judge.ts'
import { qualityPack, type PlanAtSave } from './quality-pack.ts'

/**
 * **The blind quality call's pack and judge** (SIG-A engine, D-860). Pure. The pack says each item's own facts and
 * nothing else, refs in time order, at most 40; the judge keeps a label only for a ref the pack offered, once, with no
 * figure the pack does not print. Red-proofs, each run against this file alone: the cap dropped; a ref matched by its
 * number alone; a figure in a `why` not checked — each turned a case below red.
 */
const DAY = '2026-10-28'
const minute = (hour: number, at: number): number => Date.UTC(2026, 9, 28, hour, at) / 1000
const SIGNAL: Signal = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD', signal_time: minute(10, 51), broker_day: DAY, side: 'LONG',
  e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 120, context_in_force: 'UP',
  news_blocked: null, status: 'SHADOW', detected_at: '2026-10-28T12:53:05+03:30',
}
const PLAN: PlanAtSave = {
  card_id: 'c9b6a3b7-1f4d-4d62-8b2e-6e8e4d1f0b22', written: minute(11, 30), symbol: 'XAUUSD', direction: 'SHORT', price_scale: 1000, entry_scaled: 4_172_000,
  stop_scaled: 4_176_000, target_scaled: 4_160_000, target2_scaled: null, grade: 'C', entry_type: 'FIRST_TOUCH', family: 'BLSH', invalidation: { rule: 'TRADES_BEYOND', level_scaled: 4_175_000 },
  at_1r: 'PARTIAL_BREAKEVEN', leg2: 'NONE', exit_by: '19:30', context: 'UP',
}
const pack = qualityPack({ day: DAY, proposal: null, signals: [SIGNAL], plans: [PLAN] })

describe('the pack', () => {
  it('names each item by a ref, with its own facts only', () => {
    expect(pack.items).toEqual([{ ref: 'S1', signal_id: SIGNAL.id, card_id: null }, { ref: 'P1', signal_id: null, card_id: PLAN.card_id }])
    expect(pack.text).toContain('S1 · XAUUSD buy · signal bar 10:51 · E1 4161.815 · SL 4155.245 · TP 4174.954 · ATR 6.570 · context in force: up · high-impact news within 15 min: unknown')
    expect(pack.text).toContain('P1 · XAUUSD sell · written 11:30 · entry 4172.000 · stop 4176.000 · target 4160.000 · grade C · context in force: up · setup family BLSH · entry type FIRST_TOUCH · invalidation: a trade beyond 4175.000 · at 1R: partial, then break-even · leg 2: none · out by 19:30 his clock')
    expect(pack.text).toContain('No 09:30 proposal was made.')
  })

  /** PLAN-PARTS-2 (D-1244): a one-target plan's line above is what it was. Red-proof, this file alone: the second target left out. */
  it('says both targets of a two-target plan', () => {
    expect(qualityPack({ day: DAY, proposal: null, signals: [], plans: [{ ...PLAN, target2_scaled: 4_150_000 }] }).text).toContain('target 4160.000 (first half) and 4150.000 (second half) · grade C')
  })

  it('asks about at most 40, signals first, each in time order', () => {
    const signals = Array.from({ length: 45 }, (_, index) => ({ ...SIGNAL, id: `b8a5f2a6-0e3c-4c51-9a1f-${String(index).padStart(12, '0')}`, signal_time: minute(10, 0) + (44 - index) * 60 }))
    const many = qualityPack({ day: DAY, proposal: null, signals, plans: [PLAN] })
    expect(many.items).toHaveLength(QUALITY_ITEMS_MAX)
    expect(many.items.every((item) => item.signal_id !== null)).toBe(true)
    expect(many.text.indexOf('signal bar 10:00')).toBeLessThan(many.text.indexOf('signal bar 10:01'))
  })
})

describe('the judge', () => {
  const block = (quality: unknown): string => `\`\`\`quality\n${JSON.stringify({ quality })}\n\`\`\``

  it('keeps a label per ref it names, by the item\'s id, with Persian digits read as Latin', () => {
    expect(judgeQualityAnswer(block([{ ref: 'P1', label: 'low', why: 'ورود ۴۱۷۲.۰۰۰ خلاف ترند است.' }]), pack)).toEqual({
      ok: true, labels: [{ ref: 'P1', signal_id: null, card_id: PLAN.card_id, label: 'LOW', why: 'ورود 4172.000 خلاف ترند است.' }],
    })
  })

  it('refuses no block, a ref twice or one the pack has not, and a figure the pack does not print', () => {
    expect(judgeQualityAnswer('high', pack)).toEqual({ ok: false, reason: 'UNREADABLE' })
    expect(judgeQualityAnswer(block([{ ref: 'S1', label: 'medium', why: 'x' }]), pack)).toEqual({ ok: false, reason: 'UNREADABLE' })
    expect(judgeQualityAnswer(block([{ ref: 'S1', label: 'high', why: 'a' }, { ref: 'S1', label: 'low', why: 'b' }]), pack)).toEqual({ ok: false, reason: 'REFS' })
    expect(judgeQualityAnswer(block([{ ref: 'S2', label: 'high', why: 'a' }]), pack)).toEqual({ ok: false, reason: 'REFS' })
    expect(judgeQualityAnswer(block([{ ref: 'S1', label: 'high', why: 'هدف 4200.000 است.' }]), pack)).toEqual({ ok: false, reason: 'INVENTED', figure: '4200' })
  })

  it('takes an answer that leaves an item out', () => {
    expect(judgeQualityAnswer(block([]), pack)).toEqual({ ok: true, labels: [] })
  })
})
