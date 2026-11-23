import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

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
