import { describe, expect, it } from 'vitest'

import { AI_SOURCE_NAME_MAX, AiSourceNameSchema } from '../../../../shared/schemas/ai-source.ts'
import { asAuthor, authorColumns, clampLabel, offeredSources } from './author.ts'

const CLAUDE = 'a15c0000-0000-4000-8000-000000000001'

/**
 * Red-proofs, each run against this file alone: `authorColumns` keeping the source when the author is "me" — the first
 * case red, alone; `offeredSources` dropping the card's own hidden source; `offeredSources` offering every hidden one.
 *
 * **Reworked in SET-1 (0029)**: the second box was a name he typed and is now the id of a source he picked, so "trimmed"
 * and "only spaces" have no case here any more — a name is trimmed where it is typed, in the box for a new source,
 * which `clampLabel` still serves and the last block still holds to the column's own rule.
 */
describe('authorColumns', () => {
  it('stores nothing for "me", and takes the source with it', () => {
    expect(authorColumns(null, '')).toEqual({ author: null, author_source_id: null })
    // He chose AI, picked a source, then switched back: the table refuses a source beside no author.
    expect(authorColumns(null, CLAUDE)).toEqual({ author: null, author_source_id: null })
  })

  it('stores AI with the source he picked, or with none', () => {
    expect(authorColumns('AI', CLAUDE)).toEqual({ author: 'AI', author_source_id: CLAUDE })
    expect(authorColumns('AI', '')).toEqual({ author: 'AI', author_source_id: null })
  })
})

describe('offeredSources', () => {
  const sources = [
    { id: 'claude', hidden: 0 as const },
    { id: 'old', hidden: 1 as const },
    { id: 'gpt', hidden: 0 as const },
    { id: 'older', hidden: 1 as const },
  ]

  it('offers every source he has not hidden, in the list’s order', () => {
    expect(offeredSources(sources, '').map((source) => source.id)).toEqual(['claude', 'gpt'])
  })

  it('and the hidden one the card already names — that one only — so an old card keeps who wrote it', () => {
    expect(offeredSources(sources, 'old').map((source) => source.id)).toEqual(['claude', 'old', 'gpt'])
    expect(offeredSources(sources, 'gpt').map((source) => source.id)).toEqual(['claude', 'gpt'])
  })
})

describe('clampLabel', () => {
  it('keeps the first characters the column takes, counting a character once', () => {
    expect(clampLabel('Claude')).toBe('Claude')
    expect(Array.from(clampLabel('😀'.repeat(40)))).toHaveLength(AI_SOURCE_NAME_MAX)
  })

  it('never leaves a name the column would refuse once it is trimmed, from anything the box can hold', () => {
    for (const typed of ['Claude', ' x ', 'هوش مصنوعی', 'x'.repeat(60), '😀'.repeat(40), 'Cl\u0000aude']) {
      const name = clampLabel(typed).trim()
      expect(name === '' || AiSourceNameSchema.safeParse(name).success, typed).toBe(true)
    }
  })
})

describe('asAuthor', () => {
  it.each([['AI', 'AI'], ['', null], [undefined, null], ['ai', null], ['ME', null]])('reads %j as %j', (value, expected) => {
    expect(asAuthor(value)).toBe(expected)
  })
})
