import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { InvalidationRow, OnChartBox } from './LevelLineChecks.tsx'
import { levelLinesOfSend, NO_LEVEL_LINES } from './levelLines.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'

/**
 * **The send dialog's two «روی چارت»** (CHART-1, the plan's §5, commit 11; D-1135) — what the send asks of the plan's two
 * level lines, and the boxes as drawn (static markup, D-034). The write itself, inside `send()`'s transaction, and every
 * refusal that writes nothing are `send-chart-lines.integration.test.ts`; the dialog in a real page `plan-executor.spec.ts`.
 *
 * Red-proofs, against this file alone: `chart_lines` sent with nothing offered; a line not offered sent as off (clearing
 * what is stored); `{ false, false }` dropped from the body.
 */
const BOTH = { cancel: true, invalidation: true } as const

describe('what the send asks of the two lines', () => {
  it('asks nothing when neither is offered — absent, the send writes nothing of the chart', () => {
    expect(levelLinesOfSend({ cancel: false, invalidation: false }, BOTH, BOTH)).toBeUndefined()
  })

  it('asks both as the boxes show them when both are offered — unticked too: a present object writes', () => {
    expect(levelLinesOfSend({ cancel: true, invalidation: true }, BOTH, NO_LEVEL_LINES)).toEqual(BOTH)
    expect(levelLinesOfSend({ cancel: true, invalidation: true }, NO_LEVEL_LINES, BOTH)).toEqual({ cancel: false, invalidation: false })
  })

  it('keeps what is stored for a line the dialog does not offer now — a send never clears a line he could not see', () => {
    expect(levelLinesOfSend({ cancel: false, invalidation: true }, { cancel: false, invalidation: false }, BOTH)).toEqual({ cancel: true, invalidation: false })
    expect(levelLinesOfSend({ cancel: true, invalidation: false }, BOTH, NO_LEVEL_LINES)).toEqual({ cancel: true, invalidation: false })
  })
})

describe('the boxes, as drawn', () => {
  const fa = wordsFor(PLAN_EXECUTOR_WORDS, 'fa').conditions
  const box = (props: Parameters<typeof OnChartBox>[0]): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(OnChartBox, props)))
  const row = (props: Parameters<typeof InvalidationRow>[0]): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(InvalidationRow, props)))

  it('draws «روی چارت» as one checkbox named for its line, ticked only when it is', () => {
    const off = box({ which: 'cancel', checked: false, disabled: false, onChange: () => undefined })
    expect(off).toMatch(/type="checkbox"[^>]*data-executor-on-chart="cancel"/)
    expect(off).not.toContain('checked=""')
    expect(off).toContain(`>${fa.onChart}<`)
    expect(box({ which: 'cancel', checked: true, disabled: false, onChange: () => undefined })).toContain('checked=""')
  })

  it('says the plan’s invalidation is not the order’s, with its own «روی چارت»', () => {
    const markup = row({ level: '4135.00', checked: false, disabled: false, onChange: () => undefined })
    expect(markup).toContain(fa.invalRow('4135.00'))
    expect(fa.invalRow('4135.00')).toBe('ابطال بعد از پر شدن: 4135.00 — سفارش آن را ندارد')
    expect(markup).toContain('data-executor-on-chart="invalidation"')
  })
})
