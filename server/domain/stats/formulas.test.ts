import { describe, expect, it } from 'vitest'

import { BREAKOUT_BUCKETS, BREAKOUT_DIMENSIONS } from '../../../shared/breakout/buckets.ts'
import { BREAKOUT_RULES } from '../../../shared/breakout/rules.ts'
import { NEWS_BLOCK_MINUTES } from '../../../shared/news/calendar.ts'
import { formatScaled } from '../../../shared/price.ts'
import { EXITS_BY_RULE } from '../../../shared/schemas/exit-why.ts'
import { SKILL_COMPONENTS, SKILLS } from '../../../shared/schemas/stats-blocks.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'
import { dataDictionary } from '../../analytics/dictionary.ts'
import { STATS_FORMULAS } from './formulas.ts'

/**
 * **The DATA_DICTIONARY says how every STATS-1B figure is made, with the numbers the code uses** (amendment D; D-906,
 * scope-warden's redirect). Red-proofs, each against this file alone: a part's line deleted; a number written as a
 * literal that is not its constant.
 */
const line = (figure: string): string => STATS_FORMULAS.find((one) => one.figure === figure)?.formula ?? `<no line for ${figure}>`
const hundredths = (value: number): string => formatScaled(value, 100)

describe('the statistics page’s figures in DATA_DICTIONARY.md', () => {
  it('has a line for every block, every skill and part, and every breakout figure', () => {
    const named = STATS_FORMULAS.map((one) => one.figure)
    for (const figure of [...SKILLS, ...Object.values(SKILL_COMPONENTS).flat(), ...BREAKOUT_DIMENSIONS, 'skill score', 'process: a pyramid add']) expect(named).toContain(figure)
    for (const block of ['process', 'breakouts', 'capture', 'versus', 'speed']) expect(named.some((figure) => figure.startsWith(block))).toBe(true)
    expect(new Set(named).size).toBe(named.length)
  })

  it('writes each number from the constant the code uses', () => {
    const { compressionBp, touchesOrMore } = BREAKOUT_BUCKETS
    const { followR } = BREAKOUT_RULES.outcome
    expect(BREAKOUT_BUCKETS.roomEdgeHundredths * followR.den).toBe(followR.num * 100)
    expect(line('compression')).toContain(`< ${hundredths(Math.trunc(compressionBp.tightBelow / 100))}`)
    expect(line('compression')).toContain(`> ${hundredths(Math.trunc(compressionBp.looseAbove / 100))}`)
    expect(line('touches')).toContain(`${String(touchesOrMore)}+`)
    expect(line('room')).toContain(`< ${hundredths(BREAKOUT_BUCKETS.roomEdgeHundredths)}R`)
    expect(line('news')).toContain(`< ${String(NEWS_BLOCK_MINUTES)} · ≥ ${String(NEWS_BLOCK_MINUTES)} minutes`)
    expect(line('skill score')).toContain(`n ≥ ${String(STATS_MIN_N)}`)
    expect(line('grade_edge')).toContain(`≥ ${String(STATS_MIN_N)} triggered`)
    expect(line('exits_by_rule')).toContain(EXITS_BY_RULE.join(', '))
    expect(line('EXECUTION')).toContain('NOT measured')
  })

  it('prints them after the datasets, one table row each', () => {
    const text = dataDictionary([], 'WORK')
    expect(text).toContain('## The statistics page’s figures (STATS-1B)')
    for (const one of STATS_FORMULAS) expect(text).toContain(`| ${one.figure.replaceAll('|', '\\|')} | `)
  })
})
