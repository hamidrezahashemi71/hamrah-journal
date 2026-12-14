import { describe, expect, it } from 'vitest'

import { pastedRefs } from './refs.ts'

/**
 * **The paste takes his list as he keeps it** (SETUP-BULK-1, D-1189). The list is the one he wrote in his own brief of
 * 2026-12-02, verbatim. Red-proofs, against this file alone: the `#` no longer optional; a code read twice.
 */
const HIS_LIST = `16 Nov: T-M5YJ5, T-9AAF2, T-8SGYC, T-4DR1D · 17 Nov: T-NR53W, T-02GYV, T-0DNRM, T-J68HH, T-50YYQ · 18 Nov: T-D6PRM,
T-Y26Y3, T-MEE4Z · 19 Nov: T-F7P1Q, T-WE18D, T-1X90A · 20 Nov: T-VBRCP, T-TKQ99, T-G9WDM, T-S76NP · 23 Nov: T-WC5PW,
T-5CMFP, T-NR1FG, T-NT47Y, T-7TQM5 · 24 Nov: T-GFAKH, T-B86EM, T-NNSC4, T-BPQPR, T-PXHKE, T-QQHWY, T-V8HTP, T-3QGYV,
T-SQG2X · 25 Nov: T-0YVW6, T-NMR27 · 26 Nov: T-RVV4K, T-NWYNJ, T-316R6 · 27 Nov: T-P1ADH · 30 Nov: T-BWNSY, T-R62NC,
T-V28CW, T-AS5V6, T-88ZCK, T-VEE9X · 01 Dec: T-TB40A, T-KCTFW, T-MSR4Z, T-T5Y17, T-KPTSM.`

describe('the codes in a pasted list', () => {
  it('reads his list as he keeps it: 50 codes, in his order, the day heads and the marks passed over', () => {
    const { refs, ignored } = pastedRefs(HIS_LIST)
    expect(refs).toHaveLength(50)
    expect([refs[0], refs[4], refs[19], refs[49]]).toEqual(['T-M5YJ5', 'T-NR53W', 'T-WC5PW', 'T-KPTSM'])
    expect(ignored).toEqual([])
  })

  it('takes a code with its # or without, in either case, once however often it stands there', () => {
    expect(pastedRefs('#T-M5YJ5 t-m5yj5\nT-M5YJ5, #p-8bk4w').refs).toEqual(['T-M5YJ5', 'P-8BK4W'])
  })

  it('reads a code inside a Farsi line, and one of 26 digits', () => {
    const longest = `T-${'0123456789ABCDEFGHJKMNPQRS'}`
    expect(pastedRefs(`معامله‌ی «T-9AAF2»، بعد T-8SGYC؛ و ${longest}`).refs).toEqual(['T-9AAF2', 'T-8SGYC', longest])
  })

  it('says what has the shape of a code and is none, and never guesses it', () => {
    // One digit short; an I, which no code holds; a word; one digit too many for any card.
    const tooLong = `T-${'0'.repeat(27)}`
    expect(pastedRefs(`T-M5YJ, T-3ID, e-mail, ${tooLong}, T-M5YJ`)).toEqual({ refs: [], ignored: ['T-M5YJ', 'T-3ID', 'E-MAIL', tooLong] })
  })

  it('passes over the plays named beside them, and whatever stands inside a word or a link', () => {
    expect(pastedRefs('PLAY-2, BLSH-60 v1.1, SP2L · https://x.test/day#T-M5YJ5 · x#T-9AAF2 · a/T-8SGYC')).toEqual({ refs: [], ignored: [] })
  })

  it('reads an empty field as nothing', () => {
    expect(pastedRefs('')).toEqual({ refs: [], ignored: [] })
  })
})
