import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, WRITABLE_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import {
  CALCULATOR_KEY,
  chordSaves,
  digitForKind,
  isBareKey,
  isFastPlanKey,
  isSaveChord,
  isSearchChord,
  isTypingIn,
  kindForDigit,
  KIND_FOR_DIGIT,
  NEW_CARD_KEY,
  OWN_KEYS_ATTRIBUTE,
  ownsKeys,
  SAVE_CHORD,
  type KeyChord,
} from './keymap.ts'

/** A chord with nothing held. Spread over it to add exactly the modifier a case is about. */
const bare: KeyChord = { key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }

describe('the calculator key', () => {
  it('is C', () => {
    expect(CALCULATOR_KEY).toBe('c')
  })

  /** A key that also opened a card, or also moved focus, would do two things at once. */
  it('is neither a card shortcut nor the new-card key', () => {
    expect(kindForDigit(CALCULATOR_KEY)).toBeNull()
    expect(CALCULATOR_KEY).not.toBe(NEW_CARD_KEY)
  })
})

describe('the digits come from the registry', () => {
  /**
   * Written by hand, per SPEC.md §6 — the expected values are the five kinds in display order, not
   * a list read back out of the thing under test.
   *
   * **These eight assertions are the whole cost of inserting `#plan` at index 1**, and they are
   * churn from an ordering choice rather than registry leakage: the map itself needed no edit
   * (D-064), and the property test below is what proves that. They are written out anyway,
   * because a hand-written expectation is the only kind that can catch the derivation being wrong.
   */
  it('gives 1-5 to the five kinds in display order', () => {
    expect(kindForDigit('1')).toBe('ANALYSIS')
    expect(kindForDigit('2')).toBe('PLAN')
    expect(kindForDigit('3')).toBe('TRADE')
    expect(kindForDigit('4')).toBe('RESULT')
    expect(kindForDigit('5')).toBe('NOTE')
  })

  it('reads the same map backwards', () => {
    expect(digitForKind('ANALYSIS')).toBe('1')
    expect(digitForKind('PLAN')).toBe('2')
    expect(digitForKind('TRADE')).toBe('3')
    expect(digitForKind('RESULT')).toBe('4')
    expect(digitForKind('NOTE')).toBe('5')
  })

  /**
   * **The property that lets ARCHITECTURE.md §3's recipe lose a step.**
   *
   * Not "the map has four entries" — that would pass a hardcoded map just as happily. This says the
   * map is exactly the registry, positionally, so a fifth kind is reachable by `5` the moment it is
   * registered and nobody has to remember a keyboard file exists.
   */
  it('assigns each kind he writes the digit of its position among them', () => {
    for (const [index, kind] of WRITABLE_KIND_LIST.entries()) {
      expect(digitForKind(kind.id), `${kind.id} is kind number ${String(index + 1)}`).toBe(
        String(index + 1),
      )
    }
    expect(KIND_FOR_DIGIT.size).toBe(WRITABLE_KIND_LIST.length)
  })

  /** 23B-4: a kind only a sync writes has no digit, and the five he learned did not move. */
  it('gives a sync-only kind no digit, and leaves the five digits where they were', () => {
    for (const kind of CARD_KIND_LIST.filter((one) => one.entry === 'sync-only')) expect(digitForKind(kind.id)).toBeNull()
    expect(['1', '2', '3', '4', '5'].map(kindForDigit)).toEqual(['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE'])
  })

  it('has no shortcut on 0, or on any digit past the kinds he writes', () => {
    expect(kindForDigit('0')).toBeNull()
    expect(kindForDigit(String(WRITABLE_KIND_LIST.length + 1))).toBeNull()
  })

  it('is not confused by a letter or an empty key', () => {
    expect(kindForDigit('n')).toBeNull()
    expect(kindForDigit('')).toBeNull()
  })

  /** `N` must not collide with a digit, or it would open a card and move focus at once. */
  it('keeps the new-card key out of the digit map', () => {
    expect(kindForDigit(NEW_CARD_KEY)).toBeNull()
  })
})

describe('isTypingIn', () => {
  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('treats %s as typing', (tagName) => {
    expect(isTypingIn({ tagName })).toBe(true)
  })

  it('treats a contenteditable element as typing whatever its tag', () => {
    expect(isTypingIn({ tagName: 'DIV', isContentEditable: true })).toBe(true)
  })

  it.each(['DIV', 'BUTTON', 'BODY', 'OL', 'A'])('does not treat %s as typing', (tagName) => {
    expect(isTypingIn({ tagName })).toBe(false)
  })

  /** `document.activeElement` is null on a page that has just loaded and not been clicked. */
  it('handles no focused element at all', () => {
    expect(isTypingIn(null)).toBe(false)
    expect(isTypingIn(undefined)).toBe(false)
  })

  /** React gives uppercase tag names; a hand-built element or a test double may not. */
  it('is case-insensitive about the tag name', () => {
    expect(isTypingIn({ tagName: 'textarea' })).toBe(true)
  })
})

/**
 * **The context questions answer their own keys** (SMB7-B) — inside a `data-own-keys` part the map stands aside, so 1
 * is «بله» there and never an #analysis; anywhere else the digits still pick the kinds. Red-proof, against this file
 * alone: `ownsKeys` answering false for every element — the first case red.
 */
describe('ownsKeys', () => {
  const inside = { closest: (selector: string) => (selector === `[${OWN_KEYS_ATTRIBUTE}]` ? {} : null) }
  const outside = { closest: () => null }

  it('is true inside a part marked as answering its own keys', () => {
    expect(ownsKeys(inside)).toBe(true)
  })

  it('is false anywhere else — and there 1, 2 and 3 still pick #analysis, #plan and #trade', () => {
    expect(ownsKeys(outside)).toBe(false)
    expect(ownsKeys(null)).toBe(false)
    expect(ownsKeys(undefined)).toBe(false)
    expect(ownsKeys({})).toBe(false)
    expect(['1', '2', '3'].map((digit) => kindForDigit(digit))).toEqual(['ANALYSIS', 'PLAN', 'TRADE'])
  })
})

describe('isBareKey', () => {
  it('accepts an unmodified key', () => {
    expect(isBareKey({ ...bare, key: '3' })).toBe(true)
  })

  /**
   * The three that belong to the browser and the OS. `Ctrl+1` switches tab; taking it would be a
   * bug a user could not report clearly, because the app would simply seem to have stolen a key.
   */
  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('rejects a key held with %s', (modifier) => {
    expect(isBareKey({ ...bare, key: '3', [modifier]: true })).toBe(false)
  })

  /** Shift is ours: caps lock, or coming back from a Farsi layout, must not disable the map. */
  it('still accepts a key held with shift', () => {
    expect(isBareKey({ ...bare, key: 'N', shiftKey: true })).toBe(true)
  })
})

/**
 * **Ctrl+K — the search, by the key's place** (SEARCH-1 D7, D-1177). Red-proof (plan §4): matching `key === 'k'` instead of
 * `code` fails the Farsi-layout row — there the same key types «ن».
 */
describe('isSearchChord', () => {
  const k = { ...bare, key: 'k', code: 'KeyK' }
  it('accepts Ctrl+K and Cmd+K', () => {
    expect(isSearchChord({ ...k, ctrlKey: true })).toBe(true)
    expect(isSearchChord({ ...k, metaKey: true })).toBe(true)
  })

  it('accepts the same key on his Farsi layout, where it types «ن»', () => {
    expect(isSearchChord({ ...k, key: 'ن', ctrlKey: true })).toBe(true)
  })

  it('rejects a bare K, Alt or Shift held with it, and another key typing «k»', () => {
    expect(isSearchChord(k)).toBe(false)
    expect(isSearchChord({ ...k, ctrlKey: true, altKey: true })).toBe(false)
    expect(isSearchChord({ ...k, ctrlKey: true, shiftKey: true })).toBe(false)
    expect(isSearchChord({ ...k, code: 'KeyL', ctrlKey: true })).toBe(false)
  })
})

/** **F — «پلن سریع»** (FAST-PLAN-1, D-1213). Red-proof: matching `key === 'f'` instead of `code` fails the Farsi-layout row — there it types «ب». */
describe('isFastPlanKey', () => {
  const f = { ...bare, key: 'f', code: 'KeyF' }
  it('is the physical F alone, on his Farsi layout too', () => {
    expect(isFastPlanKey(f)).toBe(true)
    expect(isFastPlanKey({ ...f, key: 'ب' })).toBe(true)
    expect(isFastPlanKey({ ...f, code: 'KeyG' })).toBe(false)
  })

  it('never with a modifier — Ctrl+F is the browser’s find — and is no other key of the page', () => {
    for (const held of ['ctrlKey', 'metaKey', 'altKey'] as const) expect(isFastPlanKey({ ...f, [held]: true }), held).toBe(false)
    expect(kindForDigit('f')).toBeNull()
    expect(['f', 'F']).not.toContain(CALCULATOR_KEY)
    expect(NEW_CARD_KEY.toLowerCase()).not.toBe('f')
  })
})

describe('isSaveChord', () => {
  it('accepts Ctrl+Enter and Cmd+Enter', () => {
    expect(isSaveChord({ ...bare, key: 'Enter', ctrlKey: true })).toBe(true)
    expect(isSaveChord({ ...bare, key: 'Enter', metaKey: true })).toBe(true)
  })

  /**
   * A bare Enter must NOT save. In a card form the caret is usually in the body textarea, where
   * Enter is a newline — he writes multi-line notes. Saving on it would make the textarea unusable
   * and would submit half-written entries.
   */
  it('rejects a bare Enter', () => {
    expect(isSaveChord({ ...bare, key: 'Enter' })).toBe(false)
  })

  it('rejects Ctrl with any other key', () => {
    expect(isSaveChord({ ...bare, key: 's', ctrlKey: true })).toBe(false)
  })

  /** UX-12 item 1: the chord is data — one key, two accelerators — and the predicate reads it. */
  it('is the save chord the map holds as data', () => {
    expect(SAVE_CHORD).toEqual({ key: 'Enter', held: ['ctrlKey', 'metaKey'] })
    expect(isSaveChord({ ...bare, key: 'Enter', altKey: true })).toBe(false)
    expect(isSaveChord({ ...bare, key: 'Enter', shiftKey: true })).toBe(false)
  })
})

/**
 * **The save chord with the focus outside the form, in its dialog** (UX-12 item 1, D-1091) — after a click on the form's
 * ground or the dialog's title the focus sits on the body, and the chord used to do nothing. Each case is one of the ways
 * it must NOT save as well as the one way it must.
 */
describe('chordSaves', () => {
  const ctrlEnter: KeyChord = { ...bare, key: 'Enter', ctrlKey: true }
  const reaching = { chord: ctrlEnter, taken: false, repeat: false, ownIsTopmost: true }

  it('saves the chord that reached the window with the form’s dialog on top', () => {
    expect(chordSaves(reaching)).toBe(true)
    expect(chordSaves({ ...reaching, chord: { ...bare, key: 'Enter', metaKey: true } })).toBe(true)
  })

  it('leaves a chord the form already answered — one press, one save', () => {
    expect(chordSaves({ ...reaching, taken: true })).toBe(false)
  })

  it('leaves a held key repeating (D-135)', () => {
    expect(chordSaves({ ...reaching, repeat: true })).toBe(false)
  })

  it('leaves the keys of a dialog stacked over the form’s — the discard question, a picture', () => {
    expect(chordSaves({ ...reaching, ownIsTopmost: false })).toBe(false)
  })

  it('is never a bare Enter, nor Ctrl with another key', () => {
    expect(chordSaves({ ...reaching, chord: { ...bare, key: 'Enter' } })).toBe(false)
    expect(chordSaves({ ...reaching, chord: { ...bare, key: 's', ctrlKey: true } })).toBe(false)
  })
})
