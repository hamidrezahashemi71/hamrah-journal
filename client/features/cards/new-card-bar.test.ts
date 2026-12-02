import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { NewCardBar } from './NewCardBar.tsx'

/**
 * **The picker in the day's bar keeps its digits** (UX-11 item 32, D-1080; no DOM layer here, D-034). In the sticky bar
 * the digit is a key tip that takes no width — drawn out of flow and shown after `N` (the geometry is
 * `e2e/day-header.spec.ts`'s) — but it is still in the button, hidden from a screen reader, and the button's own name
 * still speaks the key: nothing a hand or an ear relied on went with the width.
 *
 * Red-proof, against this file alone: the `<kbd>` drawn only in the `bar` placement — "every kind keeps its digit as a
 * key tip" failed.
 */
const html = (variant: 'bar' | 'compact'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(NewCardBar, { variant, onPick: () => undefined })))

describe('the new-card picker in the day’s bar', () => {
  it('names every kind with its shortcut', () => {
    const markup = html('compact')
    for (const [name, digit] of [['Analysis', '1'], ['Plan', '2'], ['Trade', '3'], ['Result', '4'], ['Note', '5']] as const) {
      expect(markup).toContain(`aria-label="${name}, shortcut ${digit}"`)
    }
  })

  it('every kind keeps its digit as a key tip, hidden from a screen reader', () => {
    const tips = html('compact').match(/<kbd[^>]*>\d<\/kbd>/g) ?? []
    expect(tips).toHaveLength(5)
    for (const tip of tips) expect(tip).toContain('aria-hidden="true"')
  })

  it('draws no "New" label in the bar', () => {
    expect(html('compact')).not.toContain('>New<')
    expect(html('bar')).toContain('>New<')
  })
})

/**
 * **A kind shut while the day is paused** (PAUSE-1 §2.3, D-1124): `aria-disabled`, kept in the Tab order (never `disabled`) with
 * its digit and its spoken name, and the trigger of a tooltip (Radix's closed state on it) that says why; every other kind
 * drawn exactly as before. Red-proofs, this file alone: `shut` ignored; a shut kind drawn `disabled` (out of the Tab order).
 */
describe('the picker with a kind shut', () => {
  const SENTENCE = 'The day is paused until 14:30 broker — no new plan until then.'
  const shutHtml = (shut?: ReadonlyMap<CardKindId, string>): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(NewCardBar, { variant: 'compact', onPick: () => undefined, ...(shut === undefined ? {} : { shut }) })))
  const tagOf = (markup: string, kind: string): string => {
    const at = markup.indexOf(`data-new-card="${kind}"`)
    return markup.slice(markup.lastIndexOf('<button', at), markup.indexOf('>', at) + 1)
  }

  it('draws the shut kind aria-disabled, in the Tab order, with its digit and name, as a tooltip’s trigger', () => {
    const markup = shutHtml(new Map([['PLAN', SENTENCE]]))
    const plan = tagOf(markup, 'PLAN')
    expect(plan).toContain('aria-disabled="true"')
    expect(plan).not.toMatch(/\sdisabled=""/)
    expect(plan).toContain('data-state="closed"')
    expect(plan).toContain('aria-label="Plan, shortcut 2"')
  })

  it('leaves every other kind exactly as it was', () => {
    const shut = shutHtml(new Map([['PLAN', SENTENCE]]))
    const open = shutHtml()
    for (const kind of ['ANALYSIS', 'TRADE', 'RESULT', 'NOTE']) expect(tagOf(shut, kind)).toBe(tagOf(open, kind))
    expect(tagOf(open, 'PLAN')).not.toContain('aria-disabled')
    expect(tagOf(open, 'PLAN')).not.toContain('data-state')
  })
})
