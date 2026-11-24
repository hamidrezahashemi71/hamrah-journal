import { describe, expect, it } from 'vitest'

import { REFUSAL_CODES } from './protocol.ts'
import { REFUSAL_WORDS, refusalWordsOf, TERMINAL_RETCODES } from './refusal-words.ts'

/**
 * **A refusal's words, one table for the card and the desktop window** (EXEC-CANCEL-1, commit 1 — a move, no word
 * changed): each code its own words; a SEND_FAILED with the terminal's own retcode names what that code is, any other
 * retcode the broker's, and the code after it; both languages hold every code. `gateText.test.ts` holds the same words
 * on the card's line, unchanged.
 */
describe('a refusal in words', () => {
  it('says a code’s own words, and SEND_FAILED with no retcode as the broker’s', () => {
    expect(refusalWordsOf('TOO_CLOSE', null, REFUSAL_WORDS.fa)).toBe('نزدیک‌تر از حد مجاز به قیمت')
    expect(refusalWordsOf('BAD_TOKEN', 10_031, REFUSAL_WORDS.en)).toBe('wrong token')
    expect(refusalWordsOf('SEND_FAILED', null, REFUSAL_WORDS.fa)).toBe('بروکر نپذیرفت')
  })

  it('names the terminal’s own retcode for what it is, and any other as the broker’s — with the code after it', () => {
    expect(refusalWordsOf('SEND_FAILED', 10_027, REFUSAL_WORDS.fa)).toBe('الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027)')
    expect(refusalWordsOf('SEND_FAILED', 10_027, REFUSAL_WORDS.en)).toBe('Algo Trading is off in MetaTrader (Ctrl+E) (code 10027)')
    expect(refusalWordsOf('SEND_FAILED', 10_016, REFUSAL_WORDS.fa)).toBe('بروکر نپذیرفت (کد 10016)')
  })

  it('holds every refusal code and every terminal retcode in both languages', () => {
    for (const words of [REFUSAL_WORDS.en, REFUSAL_WORDS.fa]) {
      expect(Object.keys(words.refusals).sort()).toEqual([...REFUSAL_CODES].sort())
      expect(Object.keys(words.terminalRefusals).map(Number).sort()).toEqual([...TERMINAL_RETCODES].sort())
    }
  })
})
