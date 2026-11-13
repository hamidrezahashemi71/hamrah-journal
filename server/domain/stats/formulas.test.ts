import { describe, expect, it } from 'vitest'

import { BREAKOUT_BUCKETS, BREAKOUT_DIMENSIONS } from '../../../shared/breakout/buckets.ts'
import { BREAKOUT_RULES } from '../../../shared/breakout/rules.ts'
import { NEWS_BLOCK_MINUTES } from '../../../shared/news/calendar.ts'
import { formatScaled } from '../../../shared/price.ts'
import { EXITS_BY_RULE } from '../../../shared/schemas/exit-why.ts'
import { SKILL_COMPONENTS, SKILLS } from '../../../shared/schemas/stats-blocks.ts'
import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, EXPECTANCY_MIN_N, ROLLING_WINDOWS } from '../../../shared/schemas/stats-expectancy.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'
import { dataDictionary } from '../../analytics/dictionary.ts'
import { TAIL_DIVISOR } from './bootstrap.ts'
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
    for (const figure of ['expectancy (STATS-1C)', 'average win · average loss', 'rolling expectancy', 'per play']) expect(named).toContain(figure) // D-986
    for (const figure of ['win rate', 'outcome split', 'drawdown against the caps', 'daily P&L', 'trade table']) expect(named).toContain(figure) // D-987
    expect(new Set(named).size).toBe(named.length)
  })

  it('states the bootstrap with the numbers the code draws it with (STATS-1C A1)', () => {
    const tail = BOOTSTRAP_RESAMPLES / TAIL_DIVISOR
    expect(line('expectancy (STATS-1C)')).toContain(`${String(BOOTSTRAP_RESAMPLES)} resamples`)
    expect(line('expectancy (STATS-1C)')).toContain(`fixed seed ${String(BOOTSTRAP_SEED)}`)
    expect(line('expectancy (STATS-1C)')).toContain(`the sums at ${String(tail)} and ${String(BOOTSTRAP_RESAMPLES - 1 - tail)}`)
    expect(line('expectancy (STATS-1C)')).toContain(`fewer than ${String(EXPECTANCY_MIN_N)}: the figure stays`)
    expect(line('per play')).toContain(`fewer than ${String(EXPECTANCY_MIN_N)}`)
    expect(line('rolling expectancy')).toContain(`from k = ${String(ROLLING_WINDOWS.w20)} (and k = ${String(ROLLING_WINDOWS.w50)})`)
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
    expect(text).toContain('## The statistics page’s figures (STATS-1B, STATS-1C)')
    for (const one of STATS_FORMULAS) expect(text).toContain(`| ${one.figure.replaceAll('|', '\\|')} | `)
  })
})
