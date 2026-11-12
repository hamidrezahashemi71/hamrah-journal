import { describe, expect, it } from 'vitest'

import {
  BlocksSchema,
  blocksMisfit,
  blocksOf,
  groupsOf,
  lineCount,
  paragraphsOf,
  remapBlocks,
  textDirection,
  type Block,
} from './blocks.ts'

const ZWNJ = String.fromCodePoint(0x200c)
const THUMB = String.fromCodePoint(0x1f44d)

describe('the stored shape', () => {
  it('takes sorted entries, one per line, each with an attribute', () => {
    expect(BlocksSchema.safeParse([{ line: 0, block: 'heading' }, { line: 2, dir: 'ltr' }, { line: 3, block: 'bullet', dir: 'rtl' }]).success).toBe(true)
    expect(BlocksSchema.safeParse([{ line: 1 }]).success).toBe(false)
    expect(BlocksSchema.safeParse([{ line: 2, block: 'quote' }, { line: 1, block: 'quote' }]).success).toBe(false)
    expect(BlocksSchema.safeParse([{ line: 1, block: 'quote' }, { line: 1, dir: 'rtl' }]).success).toBe(false)
    expect(BlocksSchema.safeParse([{ line: 0, block: 'table' }]).success).toBe(false)
    expect(BlocksSchema.safeParse([{ line: 0, block: 'code', href: 'x' }]).success).toBe(false)
  })

  it('counts paragraphs as lines, and refuses an entry past the text', () => {
    expect(lineCount('')).toBe(1)
    expect(lineCount('a\n\nb\n')).toBe(4)
    expect(blocksMisfit('a\nb', [{ line: 1, block: 'code' }])).toBeNull()
    expect(blocksMisfit('a\nb', [{ line: 2, block: 'code' }])).toContain('past the text')
    expect(blocksMisfit('a\nb', null)).toBeNull()
  })
})

describe('paragraphsOf, groupsOf and blocksOf — the one walk', () => {
  const text = `Title\n* one\n* two\nplain${ZWNJ}text  \n\nconst x = 1\nconst y = 2`
  const blocks: Block[] = [{ line: 0, block: 'heading' }, { line: 1, block: 'bullet' }, { line: 2, block: 'bullet', dir: 'ltr' }, { line: 5, block: 'code' }, { line: 6, block: 'code' }]

  it('cuts the body at its line breaks, offsets in the body, every character kept', () => {
    const paragraphs = paragraphsOf(text, blocks)
    expect(paragraphs.map((p) => p.text).join('\n')).toBe(text)
    for (const p of paragraphs) expect(text.slice(p.start, p.end)).toBe(p.text)
    expect(paragraphs[3]).toMatchObject({ text: `plain${ZWNJ}text  `, block: null, dir: null })
    expect(paragraphs[2]).toMatchObject({ block: 'bullet', dir: 'ltr' })
  })

  it('gathers a run of list, quote or code lines; a heading and a plain line stand alone', () => {
    expect(groupsOf(paragraphsOf(text, blocks)).map((group) => [group.block, group.paragraphs.length])).toEqual([
      ['heading', 1], ['bullet', 2], [null, 1], [null, 1], ['code', 2],
    ])
    // Two headings in a row are two headings, never one.
    expect(groupsOf(paragraphsOf('a\nb', [{ line: 0, block: 'heading' }, { line: 1, block: 'heading' }])).length).toBe(2)
  })

  it('gives back the stored shape it was walked from, and null for a text with nothing', () => {
    expect(blocksOf(paragraphsOf(text, blocks))).toEqual(blocks)
    expect(blocksOf(paragraphsOf('just text\nmore', null))).toBeNull()
  })
})

describe('remapBlocks — hand-worked edits', () => {
  it('keeps a heading he types inside, and keeps the first half of one he splits', () => {
    expect(remapBlocks('Title', 'Tit-le', [{ line: 0, block: 'heading' }])).toEqual([{ line: 0, block: 'heading' }])
    expect(remapBlocks('Title', 'My Title', [{ line: 0, block: 'heading' }])).toEqual([{ line: 0, block: 'heading' }])
    expect(remapBlocks('Title', 'Ti\ntle', [{ line: 0, block: 'heading' }])).toEqual([{ line: 0, block: 'heading' }])
    // Its first letters replaced, it is still the line it was — anywhere in the text.
    expect(remapBlocks('Higher low', 'A higher low', [{ line: 0, block: 'heading' }])).toEqual([{ line: 0, block: 'heading' }])
    expect(remapBlocks('a\nOld\nc', 'a\nNew\nc', [{ line: 1, block: 'heading' }])).toEqual([{ line: 1, block: 'heading' }])
  })

  it('moves the lines below an added or a removed line, and drops the removed line', () => {
    expect(remapBlocks('a\nb\nc', 'a\nb\nX\nc', [{ line: 1, block: 'quote' }, { line: 2, block: 'code' }])).toEqual([{ line: 1, block: 'quote' }, { line: 3, block: 'code' }])
    expect(remapBlocks('x\ny\nz', 'x\nz', [{ line: 1, block: 'bullet' }, { line: 2, block: 'number' }])).toEqual([{ line: 1, block: 'number' }])
    expect(remapBlocks('y\nz', 'z', [{ line: 0, dir: 'ltr' }, { line: 1, dir: 'rtl' }])).toEqual([{ line: 0, dir: 'rtl' }])
  })

  it('gives a line that joined the one above nothing of its own', () => {
    expect(remapBlocks('a\nb', 'a b', [{ line: 0, block: 'heading' }, { line: 1, block: 'code' }])).toEqual([{ line: 0, block: 'heading' }])
  })

  it('is null for nothing, and a copy for an unchanged text', () => {
    expect(remapBlocks('a', 'b', null)).toBeNull()
    expect(remapBlocks('a', 'b', [])).toBeNull()
    const kept = [{ line: 0, block: 'code' as const }]
    expect(remapBlocks('a', 'a', kept)).toEqual(kept)
    expect(remapBlocks('a\nb', 'z', [{ line: 1, block: 'code' }])).toBeNull()
  })
})

describe('a seeded walk of random edits — every result fits, and lines outside the edit keep their attributes', () => {
  const ALPHABET = ['a', 'b', ' ', 'م', 'ک', ZWNJ, THUMB, '\n', '\n', 'Z']
  const NAMES = ['heading', 'subheading', 'bullet', 'number', 'quote', 'code'] as const
  let seed = 20_261_112
  const random = (below: number): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return seed % below
  }
  const textOf = (length: number): string => Array.from({ length }, () => ALPHABET[random(ALPHABET.length)] ?? 'a').join('')
  const entriesOf = (text: string): Block[] =>
    Array.from({ length: lineCount(text) }, (_, line) => line).flatMap((line) =>
      random(2) === 0 ? [] : [{ line, block: NAMES[random(NAMES.length)] ?? 'code', ...(random(2) === 0 ? { dir: 'ltr' as const } : {}) }])

  it('holds for 300 edits', () => {
    for (let round = 0; round < 300; round += 1) {
      const before = textOf(1 + random(16))
      const blocks = entriesOf(before)
      const x = random(before.length + 1)
      const y = x + random(before.length - x + 1)
      const insert = textOf(random(4))
      const after = before.slice(0, x) + insert + before.slice(y)
      const moved = remapBlocks(before, after, blocks)
      const label = JSON.stringify({ before, after, blocks })
      expect(BlocksSchema.safeParse(moved ?? []).success, label).toBe(true)
      expect(blocksMisfit(after, moved), label).toBeNull()

      const shift = lineCount(insert) - lineCount(before.slice(x, y))
      const kept = new Map((moved ?? []).map((entry) => [entry.line, entry]))
      for (const p of paragraphsOf(before, blocks)) {
        if (p.block === null && p.dir === null) continue
        const want = { ...(p.block === null ? {} : { block: p.block }), ...(p.dir === null ? {} : { dir: p.dir }) }
        // A line and its break wholly before the edit stays where it was; a line starting after the edit moves with it.
        if (p.end < x) expect(kept.get(p.line), label).toEqual({ line: p.line, ...want })
        if (p.start > y) expect(kept.get(p.line + shift), label).toEqual({ line: p.line + shift, ...want })
      }
    }
  })
})

describe('textDirection — the first strong letter, as the feed’s dir="auto" resolves it', () => {
  it('reads Persian, English, and neither', () => {
    expect(textDirection('سلام world')).toBe('rtl')
    expect(textDirection('PDH 4107 بالای')).toBe('ltr')
    expect(textDirection('4107.05 — سقف')).toBe('rtl')
    expect(textDirection(`* ${THUMB} 12:30`)).toBeNull()
  })
})
