import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { GateRow } from '../../../shared/executor/send-gates.ts'
import type { EntryFar } from '../../../shared/plan-build/entry-far.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { PlanGateRows, warningIdsOf, type GateRowsShown } from './PlanGateRows.tsx'

/**
 * **Which rows warn, and the rows of the fast plan's slide 6** (FAST-PLAN-1, D-1211; static markup, D-034). One definition of
 * "something is wrong" for the form and the slides; a row named stays in its place when it passes; nothing is said of the rows
 * that are not there. Red-proofed against this file alone: an unjudged day's ✖ counted as warnings; a passing row dropped from
 * the named ones; the whole list drawn for the named ones.
 */
const IDS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'] as const
const row = (gate: GateRow['gate'], pass: boolean): GateRow => ({ gate, pass, reason: { key: pass ? 'day-ok' : 'day-ended' } })
const NO_FACTS: readonly GateRow[] = IDS.slice(2).map((gate) => ({ gate, pass: false, reason: { key: 'no-facts' } }))
const answerOf = (rows: readonly GateRow[], over: Partial<PlanGateAnswer> = {}): PlanGateAnswer =>
  ({ rows, risk_minor: null, lots_at_cap_hundredths: null, setup_outside: false, positions_only: false, ...over })
const ALL_PASS = IDS.map((gate) => row(gate, true))
const FAR: EntryFar = { atr_multiple_hundredths: 140 }
const gates = (answer: PlanGateAnswer, show?: GateRowsShown): string[] => {
  const html = renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(PlanGateRows, { answer, currency: 'USD', ...(show === undefined ? {} : { show }) })))
  return [...html.matchAll(/data-plan-gate="([^"]+)"|data-plan-gates-(unjudged|positions-only|warn-only)/g)].map((found) => found[1] ?? found[2] ?? '')
}

describe('the rows that warn', () => {
  it('none without an answer, and none when every row passes', () => {
    expect(warningIdsOf(null)).toEqual([])
    expect(warningIdsOf(answerOf(ALL_PASS))).toEqual([])
  })

  it('each ✖, the setup lock and the far entry', () => {
    const rows = ALL_PASS.map((one) => (one.gate === 'S2' || one.gate === 'S5' ? row(one.gate, false) : one))
    expect(warningIdsOf(answerOf(rows, { setup_outside: true }), FAR)).toEqual(['S2', 'S5', 'SETUP_LOCK', 'ENTRY_FAR'])
  })

  it('a day the guard did not judge warns of S1 and S2 alone — its «no facts» is nothing he can fix', () => {
    expect(warningIdsOf(answerOf([row('S1', true), row('S2', true), ...NO_FACTS]))).toEqual([])
    expect(warningIdsOf(answerOf([row('S1', true), row('S2', false), ...NO_FACTS]))).toEqual(['S2'])
  })
})

describe('the rows drawn', () => {
  it('all of them by default, with the lines about them', () => {
    expect(gates(answerOf(ALL_PASS, { positions_only: true }))).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'positions-only'])
    expect(gates(answerOf([...ALL_PASS.slice(0, 2), ...NO_FACTS]))).toEqual(['S1', 'S2', 'unjudged'])
  })

  it('only the named ones: a row that passes now stays in its place, and nothing is said of the others', () => {
    const failing = ALL_PASS.map((one) => (one.gate === 'S3' ? row('S3', false) : one))
    expect(gates(answerOf(failing, { positions_only: true }), { only: ['S2', 'S3'] })).toEqual(['S2', 'S3', 'warn-only'])
    expect(gates(answerOf(ALL_PASS, { positions_only: true }), { only: ['S2', 'S3'] })).toEqual(['S2', 'S3'])
    expect(gates(answerOf(ALL_PASS, { positions_only: true }), { only: ['S5'] })).toEqual(['S5', 'positions-only'])
  })
})
