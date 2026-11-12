import { describe, expect, it } from 'vitest'

import { BlocksSchema, blocksMisfit, lineCount, type Block } from '../../../shared/text-blocks/blocks.ts'
import { applyMark, MarksSchema, marksMisfit, type Mark } from '../../../shared/text-marks/marks.ts'
import { docOf, textOf, textSlice, type NoteText } from './doc.ts'

/**
 * **The editor opens a note and gives it back exactly** (NOTE-1A, the brief's item 3) — `docOf` then `textOf` is the
 * identity, in Node with no DOM (D-034). The first case is a synthetic twin of his starred notes of 2026-11-09: their
 * shapes measured from a backup (Persian and English lines, his own `* ` bullets, spaces at a line's end, one double
 * space, blank lines, LF only), plus what such a note may hold that those did not — ZWNJ, an emoji, a stray `\r`.
 * Red-proofs, each against this file alone: `breakStyle` not carried (the across-lines case red); `normal` not applied in
 * `textOf` (the two-marks case red); an empty paragraph dropped by `docOf` (the twin red).
 */
const ZWNJ = String.fromCodePoint(0x200c)
const THUMB = String.fromCodePoint(0x1f44d)
const same = (text: NoteText): void => { expect(textOf(docOf(text))).toEqual(text) }

const TWIN = [
  'بخش ۱ — ساختار روز',
  '',
  '* سطح PDH را از دیروز علامت بزن  ',
  '* OR-H / OR-L at 09:30 broker  ',
  'Wait for the retest.  Then the signal bar.',
  '',
  '',
  `می${ZWNJ}خواهم فقط PLAY-1 را اجرا کنم ${THUMB}`,
  'line with a stray \r inside',
  '',
].join('\n')

describe('docOf → textOf is the identity', () => {
  it('gives back a starred note’s twin character for character, with nothing set on it', () => {
    same({ body: TWIN, body_marks: null, body_blocks: null })
    same({ body: '', body_marks: null, body_blocks: null })
    same({ body: 'ends with a break\n', body_marks: null, body_blocks: null })
  })

  it('gives back his marks inside lines, a mark across a line break as one, and two marks on two lines as two', () => {
    same({ body: 'Higher low\nhere', body_marks: [{ start: 0, end: 6, bold: true }, { start: 11, end: 15, tone: 'rust', size: 'large' }], body_blocks: null })
    same({ body: 'Higher low\nhere', body_marks: [{ start: 7, end: 13, bold: true }], body_blocks: null })
    same({ body: 'Higher low\nhere', body_marks: [{ start: 0, end: 10, bold: true }, { start: 11, end: 15, bold: true }], body_blocks: null })
    same({ body: `a${THUMB}b\n\nc`, body_marks: [{ start: 1, end: 3, tone: 'olive' }, { start: 4, end: 6, bold: true }], body_blocks: null })
  })

  it('gives back every block and both directions — RTL and LTR paragraphs in one note', () => {
    same({
      body: 'عنوان\nWhy it works\nOR-L\nPDL\nfirst\nخط فارسی\ncode()\n',
      body_marks: [{ start: 0, end: 5, bold: true }],
      body_blocks: [
        { line: 0, block: 'heading', dir: 'rtl' }, { line: 1, block: 'subheading', dir: 'ltr' }, { line: 2, block: 'bullet' },
        { line: 3, block: 'bullet' }, { line: 4, block: 'number', dir: 'ltr' }, { line: 5, dir: 'rtl' }, { line: 6, block: 'code' },
      ],
    })
  })

  it('holds for 300 seeded notes with random marks and paragraphs', () => {
    const ALPHABET = ['a', 'Z', ' ', ' ', 'م', 'ک', ZWNJ, THUMB, '\n', '\n', '*', '\r']
    const NAMES = ['heading', 'subheading', 'bullet', 'number', 'quote', 'code'] as const
    let seed = 20_261_112
    const random = (below: number): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
      return seed % below
    }
    for (let round = 0; round < 300; round += 1) {
      const body = Array.from({ length: random(24) }, () => ALPHABET[random(ALPHABET.length)] ?? 'a').join('')
      const cuts = [0, ...Array.from(body).reduce<number[]>((at, char) => [...at, (at.at(-1) ?? 0) + char.length], [])]
      let marks: Mark[] = []
      for (let press = 0; press < 3; press += 1) {
        const [a, b] = [cuts[random(cuts.length)] ?? 0, cuts[random(cuts.length)] ?? 0].sort((x, y) => x - y) as [number, number]
        marks = applyMark(marks, { start: a, end: b }, [{ bold: true }, { tone: 'amber' as const }, { size: 'small' as const }][random(3)] ?? { bold: true })
      }
      const blocks: Block[] = Array.from({ length: lineCount(body) }, (_, line) => line).flatMap((line) =>
        random(3) === 0 ? [{ line, block: NAMES[random(NAMES.length)] ?? 'code', ...(random(2) === 0 ? { dir: 'rtl' as const } : {}) }] : [])
      const text: NoteText = { body, body_marks: marks.length === 0 ? null : marks, body_blocks: blocks.length === 0 ? null : blocks }
      const back = textOf(docOf(text))
      expect(back, JSON.stringify(text)).toEqual(text)
      expect(MarksSchema.safeParse(back.body_marks ?? []).success && BlocksSchema.safeParse(back.body_blocks ?? []).success).toBe(true)
      expect(marksMisfit(back.body, back.body_marks) ?? blocksMisfit(back.body, back.body_blocks)).toBeNull()
    }
  })
})

describe('textSlice — pasted text', () => {
  it('is plain paragraphs, one per line, whatever his line ends were', () => {
    const slice = textSlice('one\r\ntwo\rthree\n')
    expect(slice.content.childCount).toBe(4)
    expect(slice.content.child(1).textContent).toBe('two')
    expect(slice.content.child(3).textContent).toBe('')
    expect([slice.openStart, slice.openEnd]).toEqual([1, 1])
  })
})
