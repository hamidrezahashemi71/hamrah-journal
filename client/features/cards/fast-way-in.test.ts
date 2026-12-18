import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { kindFilledFrom, WRITABLE_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import type { FastWayIn } from './FastWayInButton.tsx'
import { slidesOf } from './kinds/index.ts'
import { NewCardBar } from './NewCardBar.tsx'

/**
 * **«پلن سریع»'s way in** (FAST-PLAN-1, D-1213): one icon beside the kind that has slides, no label — named for a screen reader, with
 * its key; shut while the day is paused or over, or while the day loads, it is `aria-disabled` and keeps its Tab stop and focus.
 *
 * Red-proofs, this file alone: the icon drawn open while shut; drawn beside every kind; its name left out; `disabled` while
 * the day loads; open while the day loads.
 */
const OPEN: FastWayIn = { onPress: () => undefined, shut: null, ready: true }
const html = (fast?: FastWayIn, language: 'en' | 'fa' = 'fa', disabled = false): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(NewCardBar, { variant: 'compact', disabled, onPick: () => undefined, ...(fast === undefined ? {} : { fast }) })))
const tagOf = (markup: string): string => /<button[^>]*data-fast-plan-open[^>]*>/.exec(markup)?.[0] ?? ''

describe('the icon beside the kind', () => {
  it('stands once, right after the kind that has slides and before the next', () => {
    const markup = html(OPEN)
    expect(markup.match(/data-fast-plan-open/g)).toHaveLength(1)
    const order = [...markup.matchAll(/data-new-card="(\w+)"|data-fast-plan-open/g)].map((hit) => hit[1] ?? 'fast')
    expect(order).toEqual(['ANALYSIS', 'PLAN', 'fast', 'TRADE', 'RESULT', 'NOTE'])
  })

  it('is an icon alone: its name is for a screen reader and the tooltip, in his language', () => {
    const tag = tagOf(html(OPEN))
    expect(tag).toContain('aria-label="پلن سریع"')
    expect(tag).toContain('aria-keyshortcuts="F"')
    expect(tagOf(html(OPEN, 'en'))).toContain('aria-label="Fast plan"')
    expect(html(OPEN).replace(/<[^>]*>/g, ' ')).not.toContain('سریع')
  })

  it('shut, not ready or while the day loads, it is aria-disabled — never disabled, which would drop the focus it holds', () => {
    for (const waiting of [html({ ...OPEN, shut: 'why' }), html({ ...OPEN, ready: false }), html(OPEN, 'fa', true)]) {
      expect(tagOf(waiting)).toContain('aria-disabled="true"')
      expect(tagOf(waiting)).not.toMatch(/\sdisabled=""/)
    }
    expect(tagOf(html(OPEN))).not.toMatch(/disabled/)
  })

  it('is not drawn where the page hands none', () => {
    expect(html()).not.toContain('data-fast-plan-open')
  })
})

describe('the kind with slides', () => {
  it('is one, and the one a pending order becomes — the kind the page asks the registry for', () => {
    expect(WRITABLE_KIND_LIST.filter((kind) => slidesOf(kind.id) !== null).map((kind) => kind.id)).toEqual([kindFilledFrom('ORDER', 'opening')?.id])
  })
})
