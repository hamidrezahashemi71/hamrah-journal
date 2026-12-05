import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { HeaderMenuSearch } from './HeaderMenuSearch.tsx'
import { boxKeyOf, rowKeyOf, type MenuKey } from './menuSearch.ts'

/**
 * **A search inside a «…» menu — what each key does** (UX-13 item 1, the plan's §2.1; D-1152). Pure rules, one test each;
 * that the menu focuses the box on open and that a letter on a row lands in it is `e2e/tags-and-filter.spec.ts`'s
 * (Radix's own handlers run in a browser only). Static markup, no DOM (D-034).
 */
const key = (name: string, over: Partial<MenuKey> = {}): MenuKey => ({ key: name, ctrlKey: false, altKey: false, metaKey: false, repeat: false, ...over })

describe('a key on a row of the menu', () => {
  it('a plain character goes into the box — Latin, Farsi, a digit, a capital', () => {
    for (const one of ['a', 'ه', '3', 'A', '‌']) expect(rowKeyOf(key(one)), one).toBe('to-box')
  })

  it('stays the row’s: Space (its press), Enter, the arrows, Esc, Tab, and any chord', () => {
    for (const one of [' ', 'Enter', 'ArrowDown', 'ArrowUp', 'Escape', 'Tab', 'Home']) expect(rowKeyOf(key(one)), one).toBe('row')
    expect(rowKeyOf(key('a', { ctrlKey: true }))).toBe('row')
    expect(rowKeyOf(key('a', { altKey: true }))).toBe('row')
    expect(rowKeyOf(key('a', { metaKey: true }))).toBe('row')
  })
})

describe('a key in the box', () => {
  it('a character types, Space too — and goes no further', () => {
    for (const one of ['a', 'ه', ' ', '3']) expect(boxKeyOf(key(one)), one).toBe('type')
  })

  it('↓ goes to the first row shown; a plain Enter is the caller’s', () => {
    expect(boxKeyOf(key('ArrowDown'))).toBe('down')
    expect(boxKeyOf(key('Enter'))).toBe('enter')
  })

  it('an auto-repeated Enter — the trigger’s Enter held into the box — is swallowed, never the caller’s', () => {
    expect(boxKeyOf(key('Enter', { repeat: true }))).toBe('swallow')
  })

  it('Esc, Tab, Backspace, ↑ and any chord pass on — Ctrl+Enter saves the lesson form', () => {
    for (const one of ['Escape', 'Tab', 'Backspace', 'ArrowUp']) expect(boxKeyOf(key(one)), one).toBe('pass')
    expect(boxKeyOf(key('Enter', { ctrlKey: true }))).toBe('pass')
    expect(boxKeyOf(key('a', { ctrlKey: true }))).toBe('pass')
  })
})

describe('the box', () => {
  it('a search field named by its label, its query shown, no browser autocomplete', () => {
    const markup = renderToStaticMarkup(createElement(HeaderMenuSearch, { label: 'Find a tag', query: 'هم', onQuery: () => undefined, onEnter: () => undefined }))
    expect(markup).toMatch(/<input[^>]*type="search"/)
    expect(markup).toContain('aria-label="Find a tag"')
    expect(markup).toContain('placeholder="Find a tag"')
    expect(markup).toContain('value="هم"')
    expect(markup).toContain('autoComplete="off"') // React's static markup keeps the prop's own spelling
    expect(markup).toContain('data-menu-search')
  })
})
