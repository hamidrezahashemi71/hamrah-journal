import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { IconButton } from './IconButton.tsx'

/**
 * **A place as an icon** (UX-11 items 24 and 25, D-1069): given `href`, `IconButton` is a link in the button's look —
 * named by its label, marked `aria-current="page"` only while its page is on screen — and without one it is the same
 * button as before. The sidebar's tools and the accounts page's way to the archived ones are built of it.
 */
const html = (element: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(element)

describe('IconButton as a link (D-1069)', () => {
  it('is an anchor to its place, named by its label, its glyph hidden', () => {
    const markup = html(createElement(IconButton, { href: '#/terminal', icon: 'monitor', label: 'MetaTrader' }))
    expect(markup).toMatch(/^<a [^>]*href="#\/terminal"/)
    expect(markup).toContain('aria-label="MetaTrader"')
    expect(markup).toContain('data-icon="monitor"')
    expect(markup).toContain('<svg')
    expect(markup).toContain('aria-hidden="true"')
    expect(markup).not.toContain('<button')
    expect(markup).not.toContain('aria-current')
  })

  it('marks the page on screen, and only it', () => {
    const here = html(createElement(IconButton, { href: '#/settings/backup', icon: 'databaseBackup', label: 'Backup', current: true }))
    expect(here).toContain('aria-current="page"')
    const elsewhere = html(createElement(IconButton, { href: '#/settings/backup', icon: 'databaseBackup', label: 'Backup', current: false }))
    expect(elsewhere).not.toContain('aria-current')
  })

  it('passes a spec its marker', () => {
    expect(html(createElement(IconButton, { href: '#/archived', icon: 'archive', label: 'Archived accounts', 'data-archived-link': true } as Parameters<typeof IconButton>[0]))).toContain('data-archived-link="true"')
  })

  it('without `href` is the button it always was — and `aria-disabled` keeps it a button that can still be pointed at', () => {
    const button = html(createElement(IconButton, { icon: 'calculator', label: 'Position size', 'aria-disabled': true }))
    expect(button).toMatch(/^<button [^>]*type="button"/)
    expect(button).toContain('aria-disabled="true"')
    expect(button).not.toMatch(/ disabled=""/)
    expect(button).not.toContain('<a ')
  })
})
