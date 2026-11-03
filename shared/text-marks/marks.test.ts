import { describe, expect, it } from 'vitest'

import { allBold, applyMark, MarksSchema, marksMisfit, marksWithin, remapMarks, segmentsOf, type Mark } from './marks.ts'

/**
 * **His marks on a card's text** (READ-1) — worked by hand, then a seeded walk of random edits over mixed Farsi, Latin
 * and emoji text (`scope-warden`'s redirect; no new dependency). Red-proofs, each against this file alone: `normal`
 * not merging touching runs (the merge case red); `remapMarks` not shifting what follows the edit (the move case red);
 * the surrogate guard dropped from `remapMarks` (the emoji case and the walk red).
 */
const TEXT = 'Higher low. مارکت یک کف بالاتر ساخت'

describe('the stored shape', () => {
  it('takes marks in order, each with a style, none overlapping — and refuses the rest', () => {
    expect(MarksSchema.safeParse([{ start: 0, end: 6, bold: true }, { start: 12, end: 17, tone: 'rust', size: 'large' }]).success).toBe(true)
    expect(MarksSchema.safeParse([{ start: 0, end: 6 }]).success).toBe(false) // no style
    expect(MarksSchema.safeParse([{ start: 4, end: 4, bold: true }]).success).toBe(false) // nothing covered
    expect(MarksSchema.safeParse([{ start: 0, end: 6, bold: true }, { start: 5, end: 9, bold: true }]).success).toBe(false) // overlapping
    expect(MarksSchema.safeParse([{ start: 0, end: 6, bold: false }]).success).toBe(false) // bold is there or absent
  })

  it('fits marks to their text: never past its end, never through a character', () => {
    expect(marksMisfit(TEXT, [{ start: 0, end: TEXT.length, bold: true }])).toBeNull()
    expect(marksMisfit(TEXT, [{ start: 0, end: TEXT.length + 1, bold: true }])).toMatch(/past the text/)
    expect(marksMisfit('ok 👍', [{ start: 0, end: 4, bold: true }])).toMatch(/in two/) // 👍 is two UTF-16 units: 3 and 4
  })
})

describe('applyMark — a press of the bar on a selection', () => {
  it('styles the selection and nothing else, and merges what touches and matches', () => {
    const bold = applyMark([], { start: 0, end: 6 }, { bold: true })
    expect(bold).toEqual([{ start: 0, end: 6, bold: true }])
    expect(applyMark(bold, { start: 6, end: 11 }, { bold: true })).toEqual([{ start: 0, end: 11, bold: true }])
  })

  it('layers a tone over part of a bold run, splitting it where the styles differ', () => {
    const marks = applyMark([{ start: 0, end: 11, bold: true }], { start: 7, end: 11 }, { tone: 'rust' })
    expect(marks).toEqual([{ start: 0, end: 7, bold: true }, { start: 7, end: 11, bold: true, tone: 'rust' }])
  })

  it('takes a style off with «normal» and «none», dropping a run left with nothing', () => {
    const marks: Mark[] = [{ start: 0, end: 6, size: 'large' }, { start: 6, end: 11, tone: 'olive' }]
    expect(applyMark(marks, { start: 0, end: 6 }, { size: 'normal' })).toEqual([{ start: 6, end: 11, tone: 'olive' }])
    expect(applyMark(marks, { start: 0, end: 11 }, { tone: 'none' })).toEqual([{ start: 0, end: 6, size: 'large' }])
  })

  it('reads the bold button as pressed only when every selected character is bold', () => {
    const marks: Mark[] = [{ start: 0, end: 6, bold: true }, { start: 6, end: 9, tone: 'amber' }, { start: 9, end: 11, bold: true }]
    expect(allBold(marks, { start: 0, end: 6 })).toBe(true)
    expect(allBold(marks, { start: 2, end: 11 })).toBe(false)
    expect(allBold([], { start: 0, end: 3 })).toBe(false)
  })
})

describe('remapMarks — his marks after he edits the text in the form', () => {
  it('keeps a mark before the edit, moves one after it, and drops what the edit covered', () => {
    // "Higher low." → "Higher LOW." — the edit is "low" → "LOW" at 7..10.
    const marks: Mark[] = [{ start: 0, end: 6, bold: true }, { start: 7, end: 10, tone: 'rust' }]
    expect(remapMarks('Higher low. Fine.', 'Higher LOW. Fine.', marks)).toEqual([{ start: 0, end: 6, bold: true }])
    const after: Mark[] = [{ start: 12, end: 16, bold: true }]
    expect(remapMarks('Higher low. Fine.', 'A much higher low. Fine.', after)).toEqual([{ start: 19, end: 23, bold: true }])
  })

  it('splits a mark around text typed inside it — the new words are plain', () => {
    expect(remapMarks('stop to BE', 'stop moved to BE', [{ start: 0, end: 10, bold: true }])).toEqual([
      { start: 0, end: 5, bold: true },
      { start: 11, end: 16, bold: true },
    ])
  })

  it('never cuts an emoji in two, and leaves null for marks the edit took whole', () => {
    expect(remapMarks('ok 👍 go', 'ok 👎 go', [{ start: 6, end: 8, bold: true }])).toEqual([{ start: 6, end: 8, bold: true }])
    // 👍 and 👎 share their first half: the edit is the whole emoji, so a mark on it goes — never half of it kept.
    expect(remapMarks('ok 👍 go', 'ok 👎 go', [{ start: 3, end: 5, bold: true }])).toBeNull()
    expect(remapMarks('abc', 'xyz', [{ start: 0, end: 3, bold: true }])).toBeNull()
    expect(remapMarks('abc', 'abcd', null)).toBeNull()
  })
})

describe('segmentsOf and marksWithin — what a drawer walks', () => {
  it('cuts the text into its runs, and clips marks to the prefix a view draws', () => {
    expect(segmentsOf('abcdef', [{ start: 1, end: 3, bold: true }])).toEqual([
      { text: 'a', style: {} }, { text: 'bc', style: { bold: true } }, { text: 'def', style: {} },
    ])
    expect(marksWithin([{ start: 2, end: 9, tone: 'olive' }, { start: 10, end: 12, bold: true }], 5)).toEqual([{ start: 2, end: 5, tone: 'olive' }])
  })
})

describe('a seeded walk of random edits — every result is a stored shape that fits, and untouched text keeps its style', () => {
  const ALPHABET = ['a', 'b', ' ', 'م', 'ک', '‌', '👍', '👎', '\n', 'Z']
  let seed = 20_261_103
  const random = (below: number): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return seed % below
  }
  const textOf = (length: number): string => Array.from({ length }, () => ALPHABET[random(ALPHABET.length)] ?? 'a').join('')
  const boundaries = (text: string): number[] => [0, ...Array.from(text).reduce<number[]>((at, char) => [...at, (at.at(-1) ?? 0) + char.length], [])]
  const styleAt = (marks: readonly Mark[], offset: number): string => JSON.stringify(marks.find((mark) => mark.start <= offset && offset < mark.end) ?? null, ['bold', 'size', 'tone'])

  /**
   * An edit reads one way only when what it put in, or what came after what it took out, differs from the text at both
   * of its edges: "Zک👍👍Z" → "Z" is the first five characters gone or the last five, and `remapMarks` takes the second
   * reading. Such edits are skipped — the rule for them is the hand-worked cases above; this walk is about the shape.
   */
  const pointAt = (text: string, offset: number): number | undefined => text.codePointAt(offset)
  const lastPointBefore = (text: string, offset: number): number | undefined => (offset === 0 ? undefined : Array.from(text.slice(0, offset)).at(-1)?.codePointAt(0))
  const oneReading = (before: string, x: number, y: number, insert: string): boolean => {
    const first = insert === '' ? pointAt(before, y) : insert.codePointAt(0)
    const last = insert === '' ? lastPointBefore(before, x) : Array.from(insert).at(-1)?.codePointAt(0)
    return x !== y || insert !== '' ? first !== pointAt(before, x) && last !== lastPointBefore(before, y) : false
  }

  it('holds for 300 edits that read one way', () => {
    let checked = 0
    for (let round = 0; round < 3000 && checked < 300; round += 1) {
      const before = textOf(1 + random(14))
      const cuts = boundaries(before)
      const pick = (): number => cuts[random(cuts.length)] ?? 0
      let marks: Mark[] = []
      for (let press = 0; press < 3; press += 1) {
        const [a, b] = [pick(), pick()].sort((x, y) => x - y) as [number, number]
        marks = applyMark(marks, { start: a, end: b }, [{ bold: true }, { tone: 'amber' as const }, { size: 'large' as const }][random(3)] ?? { bold: true })
      }
      expect(MarksSchema.safeParse(marks).success, before).toBe(true)
      expect(marksMisfit(before, marks), before).toBeNull()

      const [x, y] = [pick(), pick()].sort((p, q) => p - q) as [number, number]
      const insert = textOf(random(4))
      if (!oneReading(before, x, y, insert)) continue
      checked += 1
      const after = before.slice(0, x) + insert + before.slice(y)
      const moved = remapMarks(before, after, marks) ?? []
      expect(MarksSchema.safeParse(moved).success, `${before} → ${after}`).toBe(true)
      expect(marksMisfit(after, moved), `${before} → ${after}`).toBeNull()
      // A character before the edit, and one after it, keeps the style it had.
      if (x > 0) expect(styleAt(moved, 0), `${before} → ${after}: head`).toBe(styleAt(marks, 0))
      if (y < before.length) expect(styleAt(moved, after.length - 1), `${before} → ${after}: tail`).toBe(styleAt(marks, before.length - 1))
    }
    expect(checked).toBe(300)
  })
})
