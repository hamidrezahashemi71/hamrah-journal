import { describe, expect, it } from 'vitest'

import { ACCOUNT, breakout, day, plan, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **The three skill scores, worked by hand** (amendment D; the owner's rulings D1–D5 and Q1 of 2026-11-02; D-906). Each
 * part is a share of its own n, rounded half away from zero to a basis point; a score is the mean of the parts with
 * n ≥ 5, to a whole number. Red-proofs, each against this file alone: a part under five counted (D1); PARTLY read as
 * «بله» (D5); a lot over the panel read as within it (D4).
 */
const OCT = '2026-10-20'
const SEP = '2026-09-30'
const RULES = { end_moods: 'IMPATIENT GREEDY ANGRY', reentry_gap_min: '15' }

/** One October trade per row: adherence · entry_far · distance · exit_why · panel rows · lots · panel lots · mood · since a loss. */
const OCTOBER: readonly (readonly (string | null)[])[] = [
  ['YES', 'N', '0.20', 'TARGET', null, '0.05', '0.05', 'CALM', null],
  ['YES', 'N', '0.30', 'TARGET', null, '0.03', '0.05', 'CALM', null],
  ['YES', 'N', '0.40', 'TARGET', null, '0.10', '0.10', 'CALM', '30'],
  ['YES', 'N', '0.45', 'BE_STOP', null, '0.10', '0.05', null, '15'],
  ['YES', 'Y', '1.20', 'FEAR', null, '0.20', '0.10', null, null],
  ['PARTLY', 'Y', '2.00', 'FEAR', 'Q1', null, null, 'GREEDY', '5'],
  ['NO', null, null, 'FEAR', 'DAY_END FIRST_TOUCH', null, null, 'GREEDY', null],
  [null, null, null, '-', null, null, null, 'ANGRY', null],
]
const octoberTrades = OCTOBER.map(([adherence, far, distance, why, gates, lots, panel, mood, since], index) => trade(OCT, `09:0${String(index)}`, {
  net: '1.00', plan_adherence: adherence ?? null, entry_far: far ?? null, entry_level_atr: distance ?? null, exit_why: why ?? null, exit_reason: '-',
  gates_at_fill: gates ?? null, lots: lots ?? null, panel_lots: panel ?? null, entry_mood: mood ?? null, since_last_loss_min: since ?? null,
}))

/** October's plans: A 4 of 6 followed, C 1 of 5, one ungraded followed; two not triggered, one not stamped, one stamp pending. */
const octoberPlans = [
  ...['FOLLOWED', 'FOLLOWED', 'FOLLOWED', 'FOLLOWED', 'STOPPED', 'STOPPED'].map((outcome) => ({ grade: 'A', outcome })),
  ...['FOLLOWED', 'FAILED', 'FAILED', 'FAILED', 'STOPPED'].map((outcome) => ({ grade: 'C', outcome })),
  { grade: null, outcome: 'FOLLOWED' }, { grade: 'B', outcome: 'NO_TRIGGER' }, { grade: 'B', outcome: 'NO_TRIGGER' }, { grade: 'A', outcome: null },
].map(({ grade, outcome }) => ({ plan: plan(OCT, { grade }), outcome }))

const report = statsOf(tables({
  days: [day(SEP, RULES), day(OCT, RULES)],
  trades: [...octoberTrades, ...[0, 1].map((index) => trade(SEP, `10:0${String(index)}`, { net: '1.00', plan_adherence: 'YES', entry_far: 'N', entry_level_atr: '0.10', exit_why: 'TARGET', exit_reason: '-' }))],
  plans: [...octoberPlans.map((one) => one.plan), plan(OCT, { grade: 'A' })],
  breakouts: octoberPlans.map((one) => breakout(one.plan.card_id ?? '', OCT, { brk_outcome: one.outcome })),
}), { account: ACCOUNT, from: '2026-09-01', to: '2026-10-31' })

describe('the three skill scores, monthly', () => {
  it('works October out by hand — every part, every score, «کمترین» on the lowest', () => {
    const [october] = report.skills
    expect(october?.month).toBe('2026-10')
    expect(october?.tiles).toEqual([
      // IDEA: 6 of 12 triggered followed = 5000; A 4/6 = 6667, C 1/5 = 2000 → 5000 + 2333.5 → 7334; (5000 + 7334) ÷ 2 = 61.67 → 62
      { skill: 'IDEA', n: 12, score: 62, lowest: true, components: [{ id: 'follow_through', value_bp: 5000, n: 12 }, { id: 'grade_edge', value_bp: 7334, n: 11 }] },
      // EXECUTION: «بله» 5 of 7 answered = 7143; within K×ATR 4 of 6 judged = 6667; by rule 4 of 7 closes read = 5714 → 65.08 → 65
      { skill: 'EXECUTION', n: 8, score: 65, lowest: false, components: [{ id: 'adherence', value_bp: 7143, n: 7 }, { id: 'near_level', value_bp: 6667, n: 6 }, { id: 'exits_by_rule', value_bp: 5714, n: 7 }] },
      // PERFORMANCE: no panel row 6/8 = 7500; within the panel 3/5 = 6000; mood not an end mood 3 of the 6 with a mood = 5000
      // (ruling Q6: the two with none are left out); outside R5's 15 min 7/8 = 8750 → 68.125 → 68
      { skill: 'PERFORMANCE', n: 8, score: 68, lowest: false, components: [{ id: 'no_panel_row', value_bp: 7500, n: 8 }, { id: 'within_panel', value_bp: 6000, n: 5 }, { id: 'mood_not_end', value_bp: 5000, n: 6 }, { id: 'outside_gap', value_bp: 8750, n: 8 }] },
    ])
    // the judged distances 0.20 · 0.30 · 0.40 · 0.45 · 1.20 · 2.00 → the middle two's mean 0.425 → 0.43
    expect(october?.entry_distance).toEqual({ median_atr_hundredths: 43, n: 6 })
  })

  it('shows the months newest first, and a month whose parts are all under five as n and «نمونه کم» — no score, no «کمترین»', () => {
    expect(report.skills.map((month) => month.month)).toEqual(['2026-10', '2026-09'])
    expect(report.skills[1]?.tiles.map((tile) => [tile.skill, tile.n, tile.score, tile.lowest])).toEqual([['IDEA', 0, null, false], ['EXECUTION', 2, null, false], ['PERFORMANCE', 2, null, false]])
  })

  it('counts a part only with its own n ≥ 5, measures no gap when R5 is off, and marks the lower of two scored tiles', () => {
    const five = (rules: Record<string, string | null>) => statsOf(tables({
      days: [day(OCT, rules)],
      trades: [0, 1, 2, 3, 4].map((index) => trade(OCT, `09:0${String(index)}`, {
        net: '1.00', plan_adherence: 'YES', exit_reason: '-', exit_why: '-', since_last_loss_min: index === 0 ? '5' : null,
        lots: index < 3 ? '0.10' : null, panel_lots: index < 3 ? (index === 0 ? '0.10' : '0.05') : null,
      })),
    }), { account: ACCOUNT, from: OCT, to: OCT }).skills[0]?.tiles
    // within the panel 1 of 3 is not counted, nor the mood part — no trade has a mood, so its n is 0 (ruling Q6):
    // (10000 + 8000) ÷ 2 = 90 — counted, the within part's 3333 would make it 71
    expect(five(RULES)?.map((tile) => [tile.skill, tile.score, tile.lowest])).toEqual([['IDEA', null, false], ['EXECUTION', 100, false], ['PERFORMANCE', 90, true]])
    expect(five(RULES)?.[2]?.components.find((one) => one.id === 'mood_not_end')).toEqual({ id: 'mood_not_end', value_bp: null, n: 0 })
    expect(five({ ...RULES, reentry_gap_min: null })?.[2]?.components.at(-1)).toEqual({ id: 'outside_gap', value_bp: null, n: 0 })
  })
})
