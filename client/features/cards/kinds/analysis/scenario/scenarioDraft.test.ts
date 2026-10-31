import { describe, expect, it } from 'vitest'

import { composeBody, parseScenario } from '../../../../../../shared/ai/scenario.ts'
import { draftOfScenario, emptyScenario, scenarioDraftOf, scenarioDraftText, scenarioOfDraft, type ScenarioDraft } from './scenarioDraft.ts'

/**
 * **«افزودن سناریو»: boxes in, a block the parser reads out** (UX-7 item 8, D-844) — his idea of 2026-10-31, a short at
 * yesterday's high. Red-proof, against this file alone: the decimals check dropped — the "4016.205" case red.
 */
const GOLD = [{ symbol: 'XAUUSD', price_scale: 100 }]
const FILLED: ScenarioDraft = {
  symbol: 'XAUUSD', direction: 'SHORT', entry: '4016.20', stop: '4021.00', target: '4005.50',
  trigger: 'کندل نزولی M5 زیر سقف دیروز', invalidation: 'بسته‌شدن M5 بالای 4021.00', grade: '',
}

describe('the scenario boxes', () => {
  it('open on the account’s only symbol, and on nothing when it defines two', () => {
    expect(emptyScenario(GOLD).symbol).toBe('XAUUSD')
    expect(emptyScenario([...GOLD, { symbol: 'US30', price_scale: 10 }]).symbol).toBe('')
  })

  it('become the block the parser reads — form → block → parseScenario', () => {
    const check = scenarioOfDraft(FILLED, GOLD)
    expect(check.ok).toBe(true)
    if (!check.ok) return
    expect(parseScenario(composeBody('فروش در سقف دیروز.', check.scenario))).toEqual({ ...FILLED, grade: undefined })
    expect(check.scenario).not.toHaveProperty('grade_why')
  })

  it('carry his grade when he picked one, and no reason for it — a reason is Claude’s', () => {
    const check = scenarioOfDraft({ ...FILLED, grade: 'B' }, GOLD)
    expect(check.ok && check.scenario).toMatchObject({ grade: 'B' })
    expect(check.ok && 'grade_why' in check.scenario).toBe(false)
  })

  it('name the empty boxes in his order, and the prices that do not read at the symbol’s decimals', () => {
    expect(scenarioOfDraft({ ...FILLED, stop: '', trigger: ' ' }, GOLD)).toEqual({ ok: false, missing: ['stop', 'trigger'], unreadable: [] })
    expect(scenarioOfDraft({ ...FILLED, entry: '4016.205' }, GOLD)).toEqual({ ok: false, missing: [], unreadable: ['entry'] })
    expect(scenarioOfDraft({ ...FILLED, symbol: 'US30' }, GOLD)).toEqual({ ok: false, missing: [], unreadable: ['entry', 'stop', 'target'] })
  })

  it('round-trip through the form’s draft, and refuse a draft that is not their shape', () => {
    expect(scenarioDraftOf(scenarioDraftText(FILLED))).toEqual(FILLED)
    expect(scenarioDraftOf(scenarioDraftText(null))).toBeNull()
    expect(scenarioDraftOf('{"symbol":"XAUUSD"}')).toBeNull()
    expect(scenarioDraftOf('not json')).toBeNull()
  })

  it('open on a saved scenario as it was written', () => {
    const check = scenarioOfDraft({ ...FILLED, grade: 'A' }, GOLD)
    expect(check.ok && draftOfScenario(check.scenario)).toEqual({ ...FILLED, grade: 'A' })
  })
})
