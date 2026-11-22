import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { DirectionProvider } from '@radix-ui/react-direction'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ROOT } from '../../../shared/source-files.ts'
import { FRAMES } from './frames.ts'
import { EMOJI, ICON_NAMES, ICON_SIZES, Icon } from './index.ts'
import { ICONS } from './registry.ts'

/**
 * **The pack holds together** (ICON-1, D-1049): every name has its file and every file its name; every icon draws
 * something in a frame the pack knows; only what points along the line mirrors; a label names an icon, its absence
 * hides it. A new icon is held by this file without being listed in it.
 */
const html = (element: ReactElement): string => renderToStaticMarkup(element)

describe('the icon pack (D-1049)', () => {
  it('names one icon per drawing file, the file named as the icon', () => {
    const files = readdirSync(join(ROOT, 'client/design/icons/drawings')).map((file) => file.replace(/\.tsx$/, ''))
    expect([...files].sort()).toEqual([...ICON_NAMES].sort())
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length)
  })

  it.each(ICON_NAMES.map((name) => [name]))('%s draws something, in a frame of the pack', (name) => {
    expect(Object.keys(FRAMES)).toContain(ICONS[name].frame)
    const markup = html(createElement(Icon, { name, size: 'glyph' }))
    expect(markup).toMatch(/^<svg [^>]*aria-hidden="true"[^>]*><(path|circle|rect|ellipse|line|g) /)
    expect(markup).toContain(`viewBox="${FRAMES[ICONS[name].frame].viewBox}"`)
  })

  it('mirrors only what points along the line of text (`back`)', () => {
    expect(ICON_NAMES.filter((name) => ICONS[name].mirrors === true)).toEqual(['back'])
    const rtl = (name: 'back' | 'edit'): string => html(createElement(DirectionProvider, { dir: 'rtl' }, createElement(Icon, { name, size: 'glyph' })))
    expect(rtl('back')).toContain('<g transform="matrix(-1 0 0 1 24 0)">')
    expect(rtl('edit')).not.toContain('matrix(-1')
    expect(html(createElement(Icon, { name: 'back', size: 'glyph' }))).not.toContain('matrix(-1')
  })

  it('draws each size of the scale, and none for `css`', () => {
    for (const [size, px] of Object.entries(ICON_SIZES)) {
      const markup = html(createElement(Icon, { name: 'edit', size: size as keyof typeof ICON_SIZES }))
      if (px === null) expect(markup).not.toMatch(/ (width|height)=/)
      else expect(markup).toContain(`width="${String(px)}" height="${String(px)}"`)
    }
  })

  it('is hidden from a screen reader unless given a label, which names it', () => {
    expect(html(createElement(Icon, { name: 'bell', size: 'glyph' }))).toContain('aria-hidden="true"')
    const named = html(createElement(Icon, { name: 'bell', size: 'glyph', label: 'Alerts' }))
    expect(named).toContain('role="img"')
    expect(named).toContain('aria-label="Alerts"')
    expect(named).not.toContain('aria-hidden')
  })

  it('passes a spec its marker and a caller its class', () => {
    const markup = html(createElement(Icon, { name: 'flag', size: 'feed', className: 'tone', 'data-feed-icon': 'TP' }))
    expect(markup).toContain('class="tone"')
    expect(markup).toContain('data-feed-icon="TP"')
  })

  it('keeps the emoji glyphs as emoji, one each', () => {
    for (const glyph of Object.values(EMOJI)) expect([...new Intl.Segmenter().segment(glyph)]).toHaveLength(1)
  })
})
