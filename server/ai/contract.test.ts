import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { EVENING_SYSTEM_PROMPT, MORNING_SYSTEM_PROMPT, systemPromptFor } from './contract.ts'

/**
 * **The morning card's contract was split off without moving a byte of AI-1A's** (AI-1B, D-806). The hashes are the
 * prompts as AI-1A committed them (b32b919), taken before the split.
 */
const sha = (text: string): string => createHash('sha256').update(text).digest('hex')
const AI_1A = '172cd8076cdd3b598d9321d44eb3fdc0ffe97b3d90c02f8b0e6635b984c674c8'
const AI_1A_ALERT = '00a7544de98c63eaf18e9be977860968a2eb88fcfb7e06a2bddcac96bdd372cf'
/** The evening draft's contract as AI-1C wrote it (D-827): a change to it is a decision, made here on purpose. */
const AI_1C_EVENING = '38e0a1213ac7e667fa10c5201ed7d74c8a3dc8d7459703af7b20a9de3679f999'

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
})
