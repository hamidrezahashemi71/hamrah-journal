import type { Locator, Page } from '@playwright/test'

import type { CardKindId } from '../shared/card-kinds/types.ts'

/**
 * **A card's row, and the picker's button, found by the kind's id — never by the words it is drawn with** (UX-11 item 5,
 * D-1040). The chip reads «Plan» / «پلن» since the hashtag left the screen, and words are a language's: a spec that found
 * `#plan` by its text now finds `[data-card-chip="PLAN"]`, the attribute `CardShell` sets from the kind's id.
 */
export const kindRow = (page: Page, kind: CardKindId): Locator =>
  page.locator('ol > li').filter({ has: page.locator(`[data-card-chip="${kind}"]`) })

/** The new-card picker's button for a kind (`NewCardBar`'s `data-new-card`). */
export const newCardButton = (page: Page, kind: CardKindId): Locator => page.locator(`[data-new-card="${kind}"]`)
