import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { sha256Hex } from './sha256.ts'

const known = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

describe('sha256Hex is SHA-256', () => {
  it('at every length around a block’s edge, and past two of them', () => {
    for (let length = 0; length <= 200; length += 1) expect(sha256Hex('a'.repeat(length)), String(length)).toBe(known('a'.repeat(length)))
  })

  it('over the text’s UTF-8 bytes: Farsi, an emoji, and a long text', () => {
    for (const text of ['abc', 'لغو ساختاری: زیر کف', '😀 نیم‌فاصله', 'HAMRAH-PLAN 2\n'.repeat(700)]) expect(sha256Hex(text)).toBe(known(text))
  })
})
