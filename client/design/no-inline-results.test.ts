import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **What a press did is a toast, not a line under it** (UX-6B, D-818; `UI_DESIGN_SYSTEM.md` §3 Toast, law 2). Until
 * UX-6B every form said «ذخیره شد» / «ذخیره نشد» in a `<p data-…-said>` of its own; they all became `useToast()`. A
 * result line put back — the old `data-…-said` marker, or a `said === 'saved'` render — is red here.
 *
 * Three lines are states, not results, and stay where they are: each tells him what to do next with what only it holds
 * (D-818's rule). They are named, so another is a decision, not a slip.
 */
const STATE_LINES: Readonly<Record<string, string>> = {
  // The chat panel's refusal of a send: why nothing went, and what to do (the budget, a gate, the key).
  'client/features/ai-chat/ChatPanel.tsx': 'data-ai-said',
  // The simulator's manual fill: the price and the lots it filled at, found nowhere else.
  'client/features/sim/ManualTrade.tsx': 'data-sim-manual-said',
  // «خواندن دوباره»'s state beside its press — reading, read at the read's own moment, or not read yet and still listening:
  // the plan's §3.7 and the owner's GUARD-READ-1 brief put it there (D-1148); it changes as the guard reads, not once.
  'client/features/mt-read/ReadParts.tsx': 'data-mt-read-said',
}

const RESULT_MARKER = /data-[a-z]+(?:-[a-z]+)*-said\b/g
const RESULT_RENDER = /said\s*===\s*'(?:saved|failed)'\s*&&/

describe('no inline result lines (UX-6B, D-818)', () => {
  const sources = sourceFilesUnder('client').filter((file) => file.endsWith('.tsx'))

  it('scans the client', () => {
    expect(sources.length).toBeGreaterThan(100)
  })

  it('no `data-…-said` result line outside the three named state lines', () => {
    const found = sources.flatMap((file) => {
      const text = readFileSync(join(ROOT, file), 'utf8')
      return [...text.matchAll(RESULT_MARKER)].map((match) => match[0]).filter((marker) => STATE_LINES[file] !== marker).map((marker) => `${file}: ${marker}`)
    })
    expect(found).toEqual([])
  })

  it('no form renders «saved» or «failed» under itself', () => {
    expect(sources.filter((file) => RESULT_RENDER.test(readFileSync(join(ROOT, file), 'utf8')))).toEqual([])
  })

  it('the three state lines are still where they are named', () => {
    for (const [file, marker] of Object.entries(STATE_LINES)) expect(readFileSync(join(ROOT, file), 'utf8'), file).toContain(marker)
  })
})
