import fs from 'node:fs'
import path from 'node:path'

import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ActionRow } from './ActionRow.tsx'

/**
 * **The action row** (UX-11 item 23, D-1066) — a form's buttons, always in reach. Static markup (D-034): what the row
 * holds and says of itself is here; that it stays at the foot of what scrolls and never covers the last field is
 * geometry, `e2e/dialog-close.spec.ts`'s and `e2e/day-review.spec.ts`'s. Its stylesheet is read for the two rules a
 * browser would otherwise be the only judge of: sticky (never fixed) to the foot, and buttons that never wrap.
 * Red-proof, against this file alone: the message drawn after the buttons — the second case red.
 */
const row = (props: { ground: 'dialog' | 'page'; align?: 'end' | 'start'; message?: ReactNode; className?: string }): string =>
  renderToStaticMarkup(createElement(ActionRow, {
    ...props,
    children: createElement(Fragment, null, createElement('button', { type: 'button', 'data-first': '' }, 'Cancel'), createElement('button', { type: 'button', 'data-second': '' }, 'Save')),
  }))

const css = fs.readFileSync(path.join(import.meta.dirname, 'ActionRow.module.css'), 'utf8')
const block = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace(/[.[\]'=-]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''

describe('ActionRow', () => {
  it('names its host’s ground and its side — the inline end unless the host asks for the start', () => {
    const dialog = row({ ground: 'dialog' })
    expect(dialog).toContain('data-action-row=""')
    expect(dialog).toContain('data-ground="dialog"')
    expect(dialog).toContain('data-align="end"')
    const page = row({ ground: 'page', align: 'start' })
    expect(page).toContain('data-ground="page"')
    expect(page).toContain('data-align="start"')
  })

  it('draws the refusal with the buttons, before them, and the buttons in the order it was handed them', () => {
    const html = row({ ground: 'dialog', message: createElement('p', { role: 'alert' }, 'Not saved.') })
    expect(html.indexOf('role="alert"')).toBeGreaterThan(-1)
    expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf('data-first'))
    expect(html.indexOf('data-first')).toBeLessThan(html.indexOf('data-second'))
    expect(row({ ground: 'dialog' })).not.toContain('role="alert"')
  })

  it('takes a host’s class for its placement beside its own', () => {
    const own = /class="([^"]+)" data-action-row/.exec(row({ ground: 'dialog' }))?.[1] ?? ''
    expect(own).not.toBe('')
    expect(row({ ground: 'dialog', className: 'placed' })).toContain(`class="${own} placed"`)
  })

  it('sticks to the foot of what scrolls — sticky, never fixed — on its host’s ground, a hairline above', () => {
    const own = block('.row')
    expect(own).toMatch(/position:\s*sticky;/)
    expect(own).toMatch(/inset-block-end:\s*0;/)
    expect(own).toMatch(/border-block-start:\s*1px solid var\(--border\);/)
    expect(css).not.toMatch(/position:\s*fixed/)
    expect(block(".row[data-ground='dialog']")).toMatch(/background:\s*var\(--bg-surface\);/)
    expect(block(".row[data-ground='page']")).toMatch(/background:\s*var\(--bg-page\);/)
  })

  it('keeps its buttons on one line at any width', () => {
    expect(block('.buttons')).toMatch(/flex-wrap:\s*nowrap;/)
  })
})
