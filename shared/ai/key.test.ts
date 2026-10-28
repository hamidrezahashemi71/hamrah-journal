import { describe, expect, it } from 'vitest'

import { AiKeyInputSchema } from './key.ts'

/**
 * **The key's format is Anthropic's to judge, not the journal's** (AI-1B item 00, D-804). Red-proof against this file
 * alone: the old `^sk-ant-[A-Za-z0-9_-]{20,200}$` put back turned the second and third cases red.
 */
const parses = (key: string): boolean => AiKeyInputSchema.safeParse({ key, expires_on: '2026-11-27' }).success

describe('AiKeyInputSchema', () => {
  it('takes the fake key the saved-key path was proved with', () => {
    expect(parses('sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333')).toBe(true)
  })

  it('takes a key holding characters outside the old [A-Za-z0-9_-] set', () => {
    expect(parses('sk-ant-api03-abc.def+ghi=jkl/mno~pqr0123456789')).toBe(true)
  })

  it('trims what was pasted around the key', () => {
    expect(parses('  sk-ant-api03-abc.def+ghi=jkl/mno~pqr0123456789\n')).toBe(true)
  })

  it('refuses a space inside, a missing prefix, a key too short or too long', () => {
    expect(parses('sk-ant-api03-abcdefghij klmnopqrstuvwxyz')).toBe(false)
    expect(parses('sk-api03-abcdefghijklmnopqrstuvwxyz0123')).toBe(false)
    expect(parses('sk-ant-short')).toBe(false)
    expect(parses(`sk-ant-${'a'.repeat(301)}`)).toBe(false)
  })

  it('refuses a key with no expiry date', () => {
    expect(AiKeyInputSchema.safeParse({ key: 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333', expires_on: '' }).success).toBe(false)
  })
})
