import { DirectionProvider } from '@radix-ui/react-direction'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { tabIdsOf, tabKeyAfter, Tabs, type TabItem } from './Tabs.tsx'

/**
 * **The shelf's tablist** (CHART-1, the plan's §2.4; D-1133) — static markup (D-034) and the pure key rule: WAI-ARIA's
 * roles and states, only the shown tab in the Tab order, each tab controlling its panel's id, and the arrows turned by
 * the page's direction. The press in a real window is `e2e/chart-panel.spec.ts`.
 *
 * Red-proofs, against this file alone: every tab in the Tab order; the arrows not turned in RTL; a tab not naming its panel.
 */
const TABS: TabItem[] = [{ key: 'plans', label: 'Plans' }, { key: 'levels', label: 'Levels' }, { key: 'indicator', label: 'Indicator' }]
const KEYS = TABS.map((tab) => tab.key)

const draw = (current: string, dir: 'ltr' | 'rtl' = 'ltr'): string =>
  renderToStaticMarkup(createElement(DirectionProvider, { dir }, createElement(Tabs, { label: 'Plans panel', tabs: TABS, current, onSelect: () => undefined, idBase: 'p' })))

describe('a row of tabs, as drawn', () => {
  it('is a named tablist of tabs, the shown one selected and alone in the Tab order', () => {
    const markup = draw('levels')
    expect(markup).toMatch(/^<div role="tablist" aria-label="Plans panel"/)
    expect(markup.split('role="tab"').length - 1).toBe(3)
    expect([...markup.matchAll(/aria-selected="(true|false)"/g)].map((match) => match[1])).toEqual(['false', 'true', 'false'])
    expect([...markup.matchAll(/tabindex="(-?\d)"/g)].map((match) => match[1])).toEqual(['-1', '0', '-1'])
  })

  it('names each tab’s panel, and gives the panel its tab to be named by', () => {
    const markup = draw('plans')
    for (const key of KEYS) {
      const ids = tabIdsOf('p', key)
      expect(markup).toContain(`id="${ids.tab}"`)
      expect(markup).toContain(`aria-controls="${ids.panel}"`)
    }
    expect(tabIdsOf('p', 'levels')).toEqual({ tab: 'p-tab-levels', panel: 'p-panel-levels' })
  })

  it('draws each tab as a button that cannot submit a form', () => {
    expect(draw('plans').split('<button type="button" role="tab"').length - 1).toBe(3)
  })
})

describe('the keys that move along the row', () => {
  it('goes to the next and the previous tab, around the ends, as a left-to-right page reads', () => {
    expect(tabKeyAfter(KEYS, 'plans', 'ArrowRight', false)).toBe('levels')
    expect(tabKeyAfter(KEYS, 'indicator', 'ArrowRight', false)).toBe('plans')
    expect(tabKeyAfter(KEYS, 'plans', 'ArrowLeft', false)).toBe('indicator')
  })

  it('turns the arrows on a right-to-left page — ← is the next tab', () => {
    expect(tabKeyAfter(KEYS, 'plans', 'ArrowLeft', true)).toBe('levels')
    expect(tabKeyAfter(KEYS, 'levels', 'ArrowRight', true)).toBe('plans')
  })

  it('goes to the ends with Home and End, and ignores every other key', () => {
    expect(tabKeyAfter(KEYS, 'levels', 'Home', true)).toBe('plans')
    expect(tabKeyAfter(KEYS, 'levels', 'End', false)).toBe('indicator')
    expect(tabKeyAfter(KEYS, 'levels', 'Enter', false)).toBeNull()
    expect(tabKeyAfter(KEYS, 'gone', 'ArrowRight', false)).toBeNull()
  })
})
