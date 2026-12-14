import * as Menu from '@radix-ui/react-dropdown-menu'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { InsertionLine, MovedMark, MoveMenuItems, type MoveOffer } from './index.ts'
import { FEED_MOVE_WORDS } from './locale/index.ts'

/** **A moved card, drawn** (FEED-MOVE-1, D-1184, D-1185) — static markup (D-034): the mark's words, the line nothing reads aloud, the «…»'s two entries or the reason in their place. */
const draw = (node: ReactNode, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, node))

/** In the menu Radix needs around an item; null is that menu with nothing in it. */
const menu = (offer: MoveOffer | null): string =>
  draw(createElement(Menu.Root, { open: true, modal: false },
    createElement(Menu.Content, { forceMount: true }, offer === null ? null : createElement(MoveMenuItems, { offerOf: () => offer, onMove: () => undefined }))))

describe('a moved card', () => {
  it('the mark says in words what it is, in either language, and is no Tab stop', () => {
    for (const language of ['fa', 'en'] as const) {
      const html = draw(createElement(MovedMark), language)
      expect(html).toContain('data-moved-mark')
      expect(html).toContain(FEED_MOVE_WORDS[language].mark)
      expect(html).toMatch(/<svg[^>]*width="12"/)
      expect(html).not.toContain('tabindex')
    }
  })

  it('the line is one out-of-flow element, unseen by a screen reader, at each of its three places', () => {
    for (const place of ['between', 'first', 'last'] as const) {
      expect(draw(createElement(InsertionLine, { place }))).toMatch(new RegExp(`^<span class="[^"]+" data-insertion-line="${place}" aria-hidden="true"></span>$`))
    }
  })

  it('its «…» offers one row up and one row down, each shut at its end of the list', () => {
    const gap = { older_id: 'a', newer_id: 'b' }
    expect(menu({ hold: null, up: gap, down: gap })).toMatch(/data-move-step="up"[^>]*>یک ردیف بالاتر<.*data-move-step="down"[^>]*>یک ردیف پایین‌تر</)
    expect(menu({ hold: null, up: gap, down: gap })).not.toContain('aria-disabled')
    expect(menu({ hold: null, up: null, down: gap })).toMatch(/aria-disabled="true"[^>]*data-move-step="up"/)
    expect(menu({ hold: null, up: gap, down: null })).toMatch(/aria-disabled="true"[^>]*data-move-step="down"/)
  })

  it('or says why it may not move — and a kind that stands at its own time says nothing', () => {
    for (const hold of ['NESTED', 'HOLDS_RECORD', 'FILTERED'] as const) {
      expect(menu({ hold })).toContain(FEED_MOVE_WORDS.fa.refused[hold])
      expect(menu({ hold })).not.toContain('data-move-step')
    }
    expect(menu({ hold: 'NOT_HIS' })).toBe(menu(null))
  })

  it('counts the seconds in Latin digits, isolated in his language', () => {
    expect(draw(FEED_MOVE_WORDS.en.moved(15))).toBe('Moved · 15 s')
    expect(draw(FEED_MOVE_WORDS.fa.moved(15))).toMatch(/جابه‌جا شد · .*15.* ثانیه/)
  })
})
