import * as Menu from '@radix-ui/react-dropdown-menu'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DuplicateOffer } from '../../../shared/schemas/plan-duplicate.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DuplicateEntry } from './DuplicateMenuItem.tsx'

/**
 * «تکثیر», drawn (PLAN-DUP-1, D-1116) — static markup (D-034), in the menu Radix needs around an item. Red-proofs, each against
 * this file alone: offered while unread; offered whatever the answer; the reason not said; the other reason's words.
 */
const draw = (offer: DuplicateOffer | null): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
    createElement(Menu.Root, { open: true, modal: false },
      createElement(Menu.Content, { forceMount: true }, createElement(DuplicateEntry, { offer, onPress: () => undefined })))))

describe('DuplicateEntry', () => {
  it('is shut until the server has answered, and open only when it says so', () => {
    expect(draw(null)).toMatch(/data-duplicate="asking"[^>]*>تکثیر/)
    expect(draw(null)).toContain('aria-disabled="true"')
    expect(draw({ offered: true })).toMatch(/data-duplicate="offered"[^>]*>تکثیر/)
    expect(draw({ offered: true })).not.toContain('aria-disabled')
  })

  it('not offered, stays shut and says why', () => {
    for (const [why, words] of [['orders', 'سفارشی از این پلن در متاتریدر هست، یا شاید باشد'], ['state', 'این پلن پر شده، ثبت شده یا از دست رفته است']] as const) {
      const html = draw({ offered: false, why })
      expect(html).toContain('aria-disabled="true"')
      expect(html).toContain(words)
    }
    expect(draw({ offered: true })).not.toContain('متاتریدر')
  })
})
