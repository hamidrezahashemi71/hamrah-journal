import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../../app/locale/useWords.ts'
import buttonStyles from '../../../design/Button.module.css'
import type { WaitForImage } from './useWaitForImage.ts'
import { WaitForImageButton } from './WaitForImage.tsx'
import { escDisarms, imageSignature, onReturnRead, readsOnReturn, WAIT_OFF, type EscTarget, type WaitState } from './waitForImage.ts'

/**
 * **«منتظر عکس»'s rules** (SHOT-1 part B, D-1082; no DOM layer here, D-034): it never reads the clipboard while off;
 * on a return it reads once, focused and shown; the picture there at the arming is not new, any other is; Esc in its own
 * card disarms, one meant for a menu, a list box or a dialog above is not its; and the press as markup. The journey —
 * a real clipboard, a real focus, a save — is `e2e/shot.spec.ts`'s.
 *
 * Red-proof, against this file alone: `readsOnReturn` not asking whether it is armed — "never reads while off" failed.
 */
const PAGE = { focused: true, visible: true }
const ARMED: WaitState = { phase: 'armed', baseline: 'aa', reading: false }

describe('when a return reads the clipboard', () => {
  it('never reads while off, nor while the press’s own read is on its way', () => {
    expect(readsOnReturn(WAIT_OFF, PAGE)).toBe(false)
    expect(readsOnReturn({ phase: 'arming' }, PAGE)).toBe(false)
  })

  it('reads once, armed, on a focused page that is shown — never two at once', () => {
    expect(readsOnReturn(ARMED, PAGE)).toBe(true)
    expect(readsOnReturn({ ...ARMED, reading: true }, PAGE)).toBe(false)
    expect(readsOnReturn(ARMED, { focused: false, visible: true })).toBe(false)
    expect(readsOnReturn(ARMED, { focused: true, visible: false })).toBe(false)
  })
})

describe('what a return decides', () => {
  it('takes a picture that is not the one there at the arming', () => {
    expect(onReturnRead('aa', 'bb')).toBe('attach')
    expect(onReturnRead(null, 'bb')).toBe('attach') // nothing on the clipboard at the press: the first picture is new
  })

  it('stays armed on the same picture, or on none', () => {
    expect(onReturnRead('aa', 'aa')).toBe('stay')
    expect(onReturnRead('aa', null)).toBe('stay')
    expect(onReturnRead(null, null)).toBe('stay')
  })

  it('tells pictures apart by their bytes', async () => {
    const one = await imageSignature(new Blob([new Uint8Array([1, 2, 3])]))
    expect(one).toMatch(/^[0-9a-f]{64}$/)
    expect(await imageSignature(new Blob([new Uint8Array([1, 2, 3])]))).toBe(one)
    expect(await imageSignature(new Blob([new Uint8Array([1, 2, 4])]))).not.toBe(one)
  })
})

describe('whose Esc it is', () => {
  const card = { name: 'the card dialog' }
  const at = (dialog: unknown, layer: 'menu' | 'listbox' | null = null): EscTarget => ({
    closest: (selector: string) => (selector === 'dialog' ? dialog : layer !== null && selector.includes(`"${layer}"`) ? {} : null),
  })

  it('an Esc in its own card disarms it', () => {
    expect(escDisarms(at(card), card)).toBe(true)
  })

  it('not one meant for a menu or a list box in the card, nor for a dialog above it, nor with no target', () => {
    expect(escDisarms(at(card, 'menu'), card)).toBe(false)
    expect(escDisarms(at(card, 'listbox'), card)).toBe(false)
    expect(escDisarms(at({ name: 'a prompt over the card' }), card)).toBe(false)
    expect(escDisarms(null, card)).toBe(false)
    expect(escDisarms(at(card), null)).toBe(false)
  })
})

describe('the press', () => {
  const press = (armed: boolean): string => {
    const wait: WaitForImage = { armed, toggle: () => undefined, anchor: { current: null }, disarm: () => undefined }
    return renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(WaitForImageButton, { wait })))
  }

  it('is a quiet ghost at rest, not pressed', () => {
    const markup = press(false)
    expect(markup).toContain('Wait for a picture')
    expect(markup).toContain('aria-pressed="false"')
    expect(markup).toContain('data-wait-image')
    expect(markup).toContain(buttonStyles.ghost)
  })

  it('is raised and pressed while armed — a fill as well as the state', () => {
    const markup = press(true)
    expect(markup).toContain('aria-pressed="true"')
    expect(markup).toContain(buttonStyles.secondary)
    expect(markup).not.toContain(buttonStyles.ghost)
  })
})
