import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { EVENING_SYSTEM_PROMPT, MORNING_SYSTEM_PROMPT, QUALITY_SYSTEM_PROMPT, systemPromptFor } from './contract.ts'

/**
 * **The morning card's contract was split off without moving a byte of AI-1A's** (AI-1B, D-806). The hashes are the
 * prompts as AI-1A committed them (b32b919), taken before the split.
 */
const sha = (text: string): string => createHash('sha256').update(text).digest('hex')
/** Since D-837 rule 7 also offers a grade with one sentence — a change to these bytes is a decision, made here on purpose. */
const AI_1A = 'e6819b46bff7f01a3b5d4e100c59729af1c49de2debd14179a2bad8bb8344308'
const AI_1A_ALERT = '4ab439d3037ae66cb383b47e52ed24987959dc4ca85fea3b94dadf0dc9165196'
/** The evening draft's contract as AI-1C wrote it (D-827): a change to it is a decision, made here on purpose. */
const AI_1C_EVENING = '38e0a1213ac7e667fa10c5201ed7d74c8a3dc8d7459703af7b20a9de3679f999'
/** The blind quality call's contract as the SIG-A engine wrote it (D-860): a change to it is a decision, made here on purpose. */
const SIGA_QUALITY = '73b0e2fb18438d1e458eed38649f0d35d2bb5c3407c9ed80082a3c0335e74a3e'

describe('the contract', () => {
  it('sends every gate the bytes AI-1A sent', () => {
    expect([sha(systemPromptFor('MORNING')), sha(systemPromptFor('EVENING')), sha(systemPromptFor('ANY'))]).toEqual([AI_1A, AI_1A, AI_1A])
    expect(sha(systemPromptFor('ALERT'))).toBe(AI_1A_ALERT)
  })

  it('gives the morning card rules 1–6 and its own block in place of the scenario', () => {
    expect(MORNING_SYSTEM_PROMPT).toContain('3. Never tell him to hold, add to, close or move the stop of a position.')
    expect(MORNING_SYSTEM_PROMPT).toContain('```morning')
    expect(MORNING_SYSTEM_PROMPT).not.toContain('```scenario')
  })

  it('gives the evening draft rules 1–6, its own block, strengths first and no advice on size or rules', () => {
    expect(sha(EVENING_SYSTEM_PROMPT)).toBe(AI_1C_EVENING)
    expect(EVENING_SYSTEM_PROMPT).toContain('2. Use only numbers that appear in the context pack')
    expect(EVENING_SYSTEM_PROMPT).toContain('```evening')
    expect(EVENING_SYSTEM_PROMPT).not.toContain('```scenario')
    expect(EVENING_SYSTEM_PROMPT).toContain('His rule: strengths first.')
    expect(EVENING_SYSTEM_PROMPT).toContain('No advice on position size, risk or his rules')
  })

  it('gives the blind quality call its own text: only what was known before entry, one sentence, figures from the pack', () => {
    expect(sha(QUALITY_SYSTEM_PROMPT)).toBe(SIGA_QUALITY)
    expect(QUALITY_SYSTEM_PROMPT).toContain('```quality')
    expect(QUALITY_SYSTEM_PROMPT).toContain('no fill, no result, no later price')
    expect(QUALITY_SYSTEM_PROMPT).not.toContain('context pack: today')
  })
})
