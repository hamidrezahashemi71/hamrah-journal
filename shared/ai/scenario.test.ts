import { describe, expect, it } from 'vitest'

import { composeBody, parseScenario, scenarioSeedOf, splitBody, withoutScenarioBlock } from './scenario.ts'

/**
 * Red-proofs, each against this file alone: `parsePriceToScaled` replaced by `Math.trunc(Number(price) * priceScale)`
 * (the float path: 1.08001 × 100000 is 108000.99…, so the short's target became 108000); the losing-side check
 * dropped — each turned a case below red. `Math.round` in its place stays green at these prices: rounding hides the
 * float, which is why the parser, not a rounding, is the rule.
 */
const BLOCK = {
  symbol: 'XAUUSD',
  direction: 'LONG',
  entry: '2345.10',
  stop: '2338.05',
  target: '2360.00',
  trigger: 'بسته شدن M15 بالای 2345.10',
  invalidation: 'بسته شدن زیر 2338.05',
}
const answer = (block: unknown): string => `مشاهده: قیمت روی سطح است.\n\n\`\`\`scenario\n${JSON.stringify(block)}\n\`\`\`\n`

describe('the scenario block', () => {
  it('gives the plan exactly the scenario’s numbers, at the instrument’s scale', () => {
    const scenario = parseScenario(answer(BLOCK))
    expect(scenario).toEqual(BLOCK)
    expect(scenario && scenarioSeedOf(scenario, 100)).toEqual({
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 234510,
      stop_price_scaled: 233805,
      target_price_scaled: 236000,
      trigger: BLOCK.trigger,
      invalidation: BLOCK.invalidation,
    })
  })

  it('reads a short at a five-decimal scale with no float in the way', () => {
    const scenario = parseScenario(answer({ ...BLOCK, symbol: 'EURUSD', direction: 'SHORT', entry: '1.08515', stop: '1.08790', target: '1.08001' }))
    expect(scenario && scenarioSeedOf(scenario, 100000)).toMatchObject({ entry_price_scaled: 108515, stop_price_scaled: 108790, target_price_scaled: 108001 })
  })

  it('offers no plan when there is no block, it does not read, or a field is missing or extra', () => {
    expect(parseScenario('فقط مشاهده، بدون سناریو')).toBeNull()
    expect(parseScenario('```scenario\n{not json}\n```')).toBeNull()
    const { trigger, ...withoutTrigger } = BLOCK
    expect(trigger).toBeTruthy()
    expect(parseScenario(answer(withoutTrigger))).toBeNull()
    expect(parseScenario(answer({ ...BLOCK, volume: '0.10' }))).toBeNull()
    expect(parseScenario(answer({ ...BLOCK, entry: 2345.1 }))).toBeNull()
  })

  it('offers no plan when a price is too precise for the instrument, or the stop or target is on the wrong side', () => {
    const seed = (changed: Record<string, string>) => {
      const scenario = parseScenario(answer({ ...BLOCK, ...changed }))
      return scenario === null ? 'unread' : scenarioSeedOf(scenario, 100)
    }
    expect(seed({ entry: '2345.105' })).toBeNull()
    expect(seed({ entry: '2345.100' })).toMatchObject({ entry_price_scaled: 234_510 }) // zeros carry no value (D-1212)
    expect(seed({ stop: '2350.00' })).toBeNull()
    expect(seed({ target: '2340.00' })).toBeNull()
  })

  it('shows him the Farsi with the machine block taken out', () => {
    expect(withoutScenarioBlock(answer(BLOCK))).toBe('مشاهده: قیمت روی سطح است.')
  })
})

/** UX-7 item 8 (D-844): «افزودن سناریو» writes the block, the box shows only his words, and the parser reads it back. */
describe('his own scenario in a card', () => {
  const MINE = { ...BLOCK, direction: 'SHORT', entry: '4016.20', stop: '4021.00', target: '4005.50', grade: 'B', grade_why: 'درجهٔ خودم در این تحلیل' } as const

  it('is a block the same parser reads, after his words', () => {
    const body = composeBody('فروش در سقف دیروز.', MINE)
    expect(parseScenario(body)).toEqual(MINE)
    expect(body.startsWith('فروش در سقف دیروز.\n\n```scenario\n')).toBe(true)
  })

  it('splits back into his words and the scenario — no JSON in the box', () => {
    expect(splitBody(composeBody('فروش در سقف دیروز.', MINE))).toEqual({ text: 'فروش در سقف دیروز.', scenario: MINE })
    expect(splitBody(composeBody('', MINE))).toEqual({ text: '', scenario: MINE })
  })

  it('leaves a body with no scenario, or one that does not read, as he wrote it', () => {
    expect(composeBody('فقط متن\n', null)).toBe('فقط متن\n')
    const broken = 'متن\n\n```scenario\n{"symbol":"XAUUSD"}\n```'
    expect(splitBody(broken)).toEqual({ text: broken, scenario: null })
  })
})
