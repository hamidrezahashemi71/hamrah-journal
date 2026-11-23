import { describe, expect, it } from 'vitest'

import { portalTargetOf } from './portalTarget.ts'

/**
 * **Where a «…» menu is drawn** (TAG-2, D-1085; scope-warden's condition): a card's menu — a trigger in no dialog — on
 * the page's `body` as it always was (null is Radix's `body`); a menu whose trigger is inside a modal, inside that modal.
 */
const element = (inDialog: Element | null): Pick<Element, 'closest'> => ({
  closest: (selector: string) => (selector === 'dialog' ? inDialog : null),
})

describe('portalTargetOf', () => {
  it('leaves a card’s menu on the page’s body — a trigger in no dialog, or none yet', () => {
    expect(portalTargetOf(element(null))).toBeNull()
    expect(portalTargetOf(null)).toBeNull()
  })

  it('draws a menu inside the modal its trigger sits in', () => {
    const dialog = { tagName: 'DIALOG' } as Element
    expect(portalTargetOf(element(dialog))).toBe(dialog)
  })
})
