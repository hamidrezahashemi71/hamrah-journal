import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TagEmojiSchema } from '../../../../shared/schemas/tag.ts'
import { ROOT } from '../../../../shared/source-files.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { EmojiField } from './EmojiField.tsx'
import LIST from './emoji.json'
import { loadEmoji, searchEmoji, stepIn } from './emojiGrid.ts'

/**
 * **The tag form's emoji box** (UX-11 item 21, his answer 4; D-1071): about 150 emoji, each one a tag can carry by the
 * form's own rule, each named once in English; a search by name and word; a grid stepped by the page's direction; read
 * from the bundle when the box first opens — no package, no address outside the journal.
 */
describe('the emoji list', () => {
  it('holds about 150, each a tag emoji by the form\'s own rule, each glyph and name once', () => {
    expect(LIST.length).toBeGreaterThanOrEqual(140)
    expect(LIST.length).toBeLessThanOrEqual(160)
    for (const entry of LIST) expect(TagEmojiSchema.safeParse(entry.emoji).success, entry.name).toBe(true)
    expect(new Set(LIST.map((entry) => entry.emoji)).size).toBe(LIST.length)
    expect(new Set(LIST.map((entry) => entry.name)).size).toBe(LIST.length)
    for (const entry of LIST) for (const word of entry.keywords) expect(word).toBe(word.toLowerCase())
  })

  it('is read from the bundle, as it is written', async () => {
    expect(await loadEmoji()).toEqual(LIST)
  })

  it('is loaded by a dynamic import only — never part of the first paint — and names no address', () => {
    const source = readFileSync(join(ROOT, 'client/features/tags/settings/emojiGrid.ts'), 'utf8')
    expect(source).toContain("await import('./emoji.json')")
    const field = readFileSync(join(ROOT, 'client/features/tags/settings/EmojiField.tsx'), 'utf8')
    expect(field).not.toMatch(/from '\.\/emoji\.json'/)
    expect(readFileSync(join(ROOT, 'client/features/tags/settings/emoji.json'), 'utf8')).not.toMatch(/https?:/)
  })
})

describe('searchEmoji', () => {
  it('finds by name and by word, every word typed, in the list\'s order; nothing typed is everything', () => {
    expect(searchEmoji(LIST, '')).toBe(LIST)
    expect(searchEmoji(LIST, '  ')).toBe(LIST)
    expect(searchEmoji(LIST, 'news').map((entry) => entry.emoji)).toEqual(['📰'])
    expect(searchEmoji(LIST, 'BULL').map((entry) => entry.emoji)).toEqual(['📈', '🐂'])
    expect(searchEmoji(LIST, 'red circle').map((entry) => entry.emoji)).toEqual(['🔴'])
    expect(searchEmoji(LIST, 'no such thing')).toEqual([])
  })
})

describe('stepIn', () => {
  it('moves along the line of text — the right arrow is back on an RTL page — a row by the columns, and to the ends', () => {
    expect(stepIn(3, 'ArrowRight', 20, 8, false)).toBe(4)
    expect(stepIn(3, 'ArrowRight', 20, 8, true)).toBe(2)
    expect(stepIn(3, 'ArrowLeft', 20, 8, true)).toBe(4)
    expect(stepIn(0, 'ArrowLeft', 20, 8, false)).toBe(0)
    expect(stepIn(19, 'ArrowRight', 20, 8, false)).toBe(19)
    expect(stepIn(3, 'ArrowDown', 20, 8, false)).toBe(11)
    expect(stepIn(15, 'ArrowDown', 20, 8, false)).toBe(15)
    expect(stepIn(11, 'ArrowUp', 20, 8, false)).toBe(3)
    expect(stepIn(3, 'ArrowUp', 20, 8, false)).toBe(3)
    expect([stepIn(7, 'Home', 20, 8, false), stepIn(7, 'End', 20, 8, false)]).toEqual([0, 19])
    expect(stepIn(7, 'a', 20, 8, false)).toBeNull()
    expect(stepIn(0, 'ArrowRight', 0, 8, false)).toBeNull()
  })
})

describe('the field, closed', () => {
  it('is the same text box, saying it opens a box — and draws none until pressed', () => {
    const html = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(EmojiField, { id: 'e', value: '📰', onChange: () => undefined })))
    expect(html).toMatch(/<input [^>]*id="e"/)
    expect(html).toContain('value="📰"')
    expect(html).toContain('data-tag-emoji="true"')
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('data-emoji-box')
  })
})
