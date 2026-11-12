import { describe, expect, it } from 'vitest'

import { assignRefs, CardRefSchema, firstFreeRef, refDigitsOf, refOf, refsIn } from './ref.ts'

/**
 * **A card's reference id** (NOTE-1B, D-975). The expected digits were computed outside this code — the uuid read as one
 * 128-bit number in Python, written in Crockford base 32 least significant digit first — so a broken encoder cannot agree
 * with itself here.
 */
const REAL = '0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5b'

describe('the reference id of a card', () => {
  it('is the kind letter and the uuid\'s five lowest base-32 digits — Crockford, so no I, L, O or U', () => {
    expect(refDigitsOf(REAL)).toBe('VJJY3QM3CR6N8W59TTJRKPR3F0')
    expect(refOf('N', REAL)).toBe('N-VJJY3')
    expect(refDigitsOf(REAL)).not.toMatch(/[ILOU]/)
  })

  it('reads the low digits, where a test fixture\'s ids differ — never its first bytes, which they share', () => {
    expect(refOf('T', 'ca0d0000-0000-4000-8000-000000000001')).toBe('T-10000')
    expect(refOf('T', 'ca0d0000-0000-4000-8000-000000000002')).toBe('T-20000')
  })

  it('grows by the next digit of its own uuid: a longer ref extends the shorter', () => {
    expect(refOf('P', REAL, 6)).toBe('P-VJJY3Q')
    expect(refOf('P', REAL, 6).startsWith(refOf('P', REAL))).toBe(true)
  })

  it('takes six digits when another card already holds its five — the earlier card keeps its own', () => {
    const first = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000000'
    const second = 'aaaaaaaa-aaaa-4aaa-8aaa-000002000000' // the same lowest 25 bits; bit 25 differs
    expect(refOf('N', second)).toBe(refOf('N', first))
    const held = new Set([refOf('N', first)])
    expect(firstFreeRef('N', second, (ref) => held.has(ref))).toBe('N-000001')
  })

  it('assigns refs earliest written first, by the instant and not the text — offsets differ — then by id', () => {
    const first = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000000'
    const second = 'aaaaaaaa-aaaa-4aaa-8aaa-000002000000'
    // 10:00+03:30 is 06:30Z — earlier than 07:00Z, though its text sorts after.
    const refs = assignRefs([
      { id: second, created_at: '2026-11-12T10:00:00+03:30', letter: 'N' },
      { id: first, created_at: '2026-11-12T07:00:00Z', letter: 'N' },
    ], new Set())
    expect(refs.get(second)).toBe('N-00000')
    expect(refs.get(first)).toBe('N-000000')
    // A ref already in the journal is never given again.
    expect(assignRefs([{ id: second, created_at: '2026-11-12T10:00:00+03:30', letter: 'N' }], new Set(['N-00000'])).get(second)).toBe('N-000001')
  })

  it('is stored only in its own shape: a capital, a hyphen, five to twenty-six Crockford digits', () => {
    for (const ref of ['N-VJJY3', 'P-VJJY3Q', `A-${refDigitsOf(REAL)}`]) expect(CardRefSchema.safeParse(ref).success, ref).toBe(true)
    for (const ref of ['N-VJJY', 'n-VJJY3', 'N-VJJYO', 'NN-VJJY3', 'N_VJJY3', `A-${refDigitsOf(REAL)}0`]) expect(CardRefSchema.safeParse(ref).success, ref).toBe(false)
  })
})

describe('the refs a message names', () => {
  it('finds each #X-… once, in order, in either case — in Farsi text too', () => {
    expect(refsIn('این را با #n-vjjy3 و #P-VJJY3Q مقایسه کن، و دوباره #N-VJJY3.')).toEqual(['N-VJJY3', 'P-VJJY3Q'])
  })

  it('finds a ref typed short or with a letter Crockford leaves out — so it can be said to match nothing, never guessed', () => {
    expect(refsIn('see #N-7K3Q and #N-7K3QO')).toEqual(['N-7K3Q', 'N-7K3QO'])
  })

  it('leaves alone what is not shaped like one', () => {
    expect(refsIn('#note #A-1 N-VJJY3 #-VJJY3 email@x.com#')).toEqual([])
  })

  it('reads a ref only where one can start — never inside a word or a link (review m1)', () => {
    expect(refsIn('https://example.com/page#a-section and x#T-shirt')).toEqual([])
    expect(refsIn('(#N-VJJY3)، «#P-VJJY3Q» و ببین:#R-VJJY3')).toEqual(['N-VJJY3', 'P-VJJY3Q', 'R-VJJY3'])
  })
})
