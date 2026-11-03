import { describe, expect, it } from 'vitest'

import { markedText } from './marks-text.ts'

/**
 * **His marks as `day.md` writes them** (READ-1) — by hand. Red-proofs, each against this file alone: the edge spaces
 * taken inside the wrap (the spaces case red); a run wrapped across its line break (the lines case red).
 */
describe('markedText', () => {
  it('writes the text as it is when it has no marks', () => {
    expect(markedText('Long from the sweep.', null)).toBe('Long from the sweep.')
  })

  it('writes bold as **…**, size and colour as a Pandoc span, and both together', () => {
    expect(markedText('Higher low here', [{ start: 0, end: 10, bold: true }])).toBe('**Higher low** here')
    expect(markedText('Higher low here', [{ start: 11, end: 15, tone: 'rust', size: 'large' }])).toBe('Higher low [here]{.large .rust}')
    expect(markedText('مارکت یک کف بالاتر ساخت', [{ start: 9, end: 18, bold: true, tone: 'olive' }])).toBe('مارکت یک [**کف بالاتر**]{.olive} ساخت')
  })

  it('keeps the spaces at a run’s edges outside it, and wraps each line of a run on its own', () => {
    expect(markedText('a  bold  b', [{ start: 1, end: 9, bold: true }])).toBe('a  **bold**  b')
    expect(markedText('one\ntwo', [{ start: 0, end: 7, size: 'small' }])).toBe('[one]{.small}\n[two]{.small}')
  })
})
