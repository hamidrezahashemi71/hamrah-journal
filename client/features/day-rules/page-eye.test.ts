import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { localDay } from '../../../shared/time.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, PageMoneyContext, revealKey, useBalanceVeil, type BalanceVeil, type DayRulesState, type PageMoney } from './dayRules.ts'
import { PageEye } from './PageEye.tsx'
import { pageEyeOf, pressPageEye } from './pageEye.ts'

/**
 * **A page's own eye — one table of states, and a look counted once** (STATS-EYE-1, D-1156; the owner's ruling 2026-12-05:
 * «آمار» gets its own show / hide). Each state of `pageEyeOf`'s table read through the real `useBalanceVeil` under the
 * rules and the page's own hide; then the presses themselves, in a row, each re-reading the veil as the page does after a
 * press. Static markup (D-034). That «آمار» puts the eye above its blocks and every block follows it is
 * `stats/stats-eye.test.ts`'s and `e2e/stats.spec.ts`'s.
 *
 * Red-proofs, each against this file alone after a green no-op: the page's hide ignored by the veil; a look offered again
 * once one is held (pressed again, counted twice); a hide that ends the look; an eye drawn while the read is on its way.
 */
const MINE = 'acct-mine'
const TODAY = localDay()
const KEY = revealKey(MINE, TODAY)

type Rule = 'shows' | 'hides' | 'failed' | 'loading' | 'another'
/** The rules as read, the page's money, and what the presses did: looks taken, looks ended. */
interface World { rule: Rule; revealed: ReadonlySet<string>; money: PageMoney; looks: number; ends: number }

const worldOf = (rule: Rule, looked: boolean, money: PageMoney): World => ({ rule, revealed: new Set(looked ? [KEY] : []), money, looks: 0, ends: 0 })

const stateOf = (world: World): DayRulesState => ({
  accountId: world.rule === 'another' ? 'acct-another' : MINE,
  status: world.rule === 'loading' ? 'loading' : world.rule === 'failed' ? 'failed' : 'ready',
  today: world.rule === 'loading' || world.rule === 'failed' ? null : { day: TODAY, balance_shown: world.rule !== 'hides' } as DayRulesToday,
  unveiled: false,
  revealed: world.revealed,
  reveal: () => { world.looks += 1; world.revealed = new Set([...world.revealed, KEY]) },
  hide: () => { world.ends += 1; world.revealed = new Set([...world.revealed].filter((one) => one !== KEY)) },
})

const inWorld = (world: World, node: ReturnType<typeof createElement>): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: stateOf(world) }, createElement(PageMoneyContext, { value: world.money }, node))))

/** The veil of MINE as a block under the page reads it. */
function veilIn(world: World): BalanceVeil {
  const seen: { veil?: BalanceVeil } = {}
  const Probe = () => { seen.veil = useBalanceVeil(MINE); return null }
  inWorld(world, createElement(Probe))
  if (seen.veil === undefined) throw new Error('the probe did not render')
  return seen.veil
}

const rowOf = (world: World) => {
  const veil = veilIn(world)
  const offer = pageEyeOf(veil)
  return { drawn: veil.veiled() ? '••••' : 'money', eye: offer === null ? 'none' : `${offer.offers}${offer.look ? ' + the look' : ''}` }
}

describe('a page’s own eye: the table of states', () => {
  it.each([
    ['the rule shows', worldOf('shows', false, 'by-rule'), { drawn: 'money', eye: 'hide' }],
    ['the rule shows; the page hides', worldOf('shows', false, 'hidden'), { drawn: '••••', eye: 'show' }],
    ['the rule hides, no look', worldOf('hides', false, 'by-rule'), { drawn: '••••', eye: 'show + the look' }],
    ['the rule hides, no look; the page hides', worldOf('hides', false, 'hidden'), { drawn: '••••', eye: 'show + the look' }],
    ['the read failed (fails closed), no look', worldOf('failed', false, 'by-rule'), { drawn: '••••', eye: 'show + the look' }],
    ['the rule hides, a look held', worldOf('hides', true, 'by-rule'), { drawn: 'money', eye: 'hide' }],
    ['the rule hides, a look held; the page hides', worldOf('hides', true, 'hidden'), { drawn: '••••', eye: 'show' }],
    ['the read on its way', worldOf('loading', false, 'by-rule'), { drawn: '••••', eye: 'none' }],
    ['another account’s read', worldOf('another', false, 'by-rule'), { drawn: '••••', eye: 'none' }],
  ] as const)('%s', (_state, world, expected) => {
    expect(rowOf(world)).toEqual(expected)
  })

  it('no account’s rules at all: hidden, and no eye', () => {
    const seen: { veil?: BalanceVeil } = {}
    const Probe = () => { seen.veil = useBalanceVeil(MINE); return null }
    renderToStaticMarkup(createElement(Probe))
    expect(seen.veil?.veiled()).toBe(true)
    expect(seen.veil === undefined ? 'unread' : pageEyeOf(seen.veil)).toBeNull()
  })

  it('is drawn as the header’s eye, in its words — pressed while the money is hidden; nothing while the read is on its way', () => {
    const eye = (world: World): string => inWorld(world, createElement(PageEye, { accountId: MINE, onMoney: () => undefined }))
    expect(eye(worldOf('hides', false, 'by-rule'))).toMatch(/^<button type="button"[^>]*aria-pressed="true" aria-label="Show balance" title="Show balance" data-page-eye="acct-mine">/)
    expect(eye(worldOf('shows', false, 'by-rule'))).toMatch(/aria-pressed="false" aria-label="Hide balance"/)
    expect(eye(worldOf('loading', false, 'by-rule'))).toBe('')
  })
})

describe('a page’s own eye: the presses', () => {
  /** One press as the page makes it: the offer of the veil read now, the page's money and the look as it says. */
  const press = (world: World): string => {
    const veil = veilIn(world)
    const offer = pageEyeOf(veil)
    if (offer === null) throw new Error('no eye to press')
    pressPageEye(offer, veil, (money) => { world.money = money })
    return offer.offers
  }

  it('lifts a hidden balance by ONE look, the header’s own, counted once — however often he presses after; a hide never ends it', () => {
    const world = worldOf('hides', false, 'by-rule')
    expect([press(world), press(world), press(world), press(world), press(world)]).toEqual(['show', 'hide', 'show', 'hide', 'show'])
    expect({ looks: world.looks, ends: world.ends, held: world.revealed.has(KEY), drawn: rowOf(world).drawn }).toEqual({ looks: 1, ends: 0, held: true, drawn: 'money' })
  })

  it('while the rule shows: hides and shows the page alone — no look taken', () => {
    const world = worldOf('shows', false, 'by-rule')
    expect([press(world), world.money, press(world), world.money]).toEqual(['hide', 'hidden', 'show', 'by-rule'])
    expect({ looks: world.looks, ends: world.ends }).toEqual({ looks: 0, ends: 0 })
  })

  it('with a look held and the page hidden: shows it again with no second look', () => {
    const world = worldOf('hides', true, 'hidden')
    expect(press(world)).toBe('show')
    expect({ looks: world.looks, money: world.money, drawn: rowOf(world).drawn }).toEqual({ looks: 0, money: 'by-rule', drawn: 'money' })
  })
})
