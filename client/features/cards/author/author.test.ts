import { describe, expect, it } from 'vitest'

import { AUTHOR_LABEL_MAX, AuthorLabelSchema } from '../../../../shared/schemas/card-authorship.ts'
import { asAuthor, authorColumns, clampLabel } from './author.ts'

/** Red-proof, against this file alone: `authorColumns` keeping the label when the author is "me" — the first case red, alone. */
describe('authorColumns', () => {
  it('stores nothing for "me", and takes the label with it', () => {
    expect(authorColumns(null, '')).toEqual({ author: null, author_label: null })
    // He chose AI, typed a name, then switched back: the table refuses a label beside no author.
    expect(authorColumns(null, 'Claude')).toEqual({ author: null, author_label: null })
  })

  it('stores AI with its label trimmed, or with none', () => {
    expect(authorColumns('AI', '  Claude ')).toEqual({ author: 'AI', author_label: 'Claude' })
    expect(authorColumns('AI', '')).toEqual({ author: 'AI', author_label: null })
    expect(authorColumns('AI', '   ')).toEqual({ author: 'AI', author_label: null })
  })

  it('never builds a label the column would refuse, from anything the box can hold', () => {
    for (const typed of ['Claude', ' x ', 'هوش مصنوعی', 'x'.repeat(60), '😀'.repeat(40)]) {
      const { author_label: label } = authorColumns('AI', clampLabel(typed))
      expect(label === null || AuthorLabelSchema.safeParse(label).success, typed).toBe(true)
    }
  })
})

describe('clampLabel', () => {
  it('keeps the first characters the column takes, counting a character once', () => {
    expect(clampLabel('Claude')).toBe('Claude')
    expect(Array.from(clampLabel('😀'.repeat(40)))).toHaveLength(AUTHOR_LABEL_MAX)
  })
})

describe('asAuthor', () => {
  it.each([['AI', 'AI'], ['', null], [undefined, null], ['ai', null], ['ME', null]])('reads %j as %j', (value, expected) => {
    expect(asAuthor(value)).toBe(expected)
  })
})
