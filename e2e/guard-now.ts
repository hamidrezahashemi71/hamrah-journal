import { expect, type Locator, type Page } from '@playwright/test'

/**
 * **The guard's now, found where it is drawn at the suite's width** (GUARD-BOX-1 §2.3, D-1141). At Playwright's 1280 the
 * side column is not drawn, so «وضعیت روز»'s faint line is a press, and the guard's now — its sentence, the four
 * measures, the small lines — opens under it. This presses it once if it is folded (the fold is remembered, so after a
 * reload it is still open) and hands back that now. At 1440 the same now is the side box's (`guard-box.spec.ts`).
 *
 * It is pressed, never hovered: a hovered press shows the same now in a tooltip too, and Radix draws a tooltip's text a
 * second time, hidden, for a screen reader — every marker would then be found twice.
 */
export async function guardNow(page: Page): Promise<Locator> {
  const press = page.locator('[data-strip-row="guard"] button[aria-expanded]')
  await expect(press).toBeVisible()
  if ((await press.getAttribute('aria-expanded')) !== 'true') await press.click()
  await expect(press).toHaveAttribute('aria-expanded', 'true')
  return page.locator('[data-guard-disclosure] [data-guard-now]')
}

/** «وضعیت روز»'s faint line itself — the risk left, the trades, the guard in two words. */
export const guardLine = (page: Page): Locator => page.locator('[data-strip-row="guard"] [data-guard-line]')
