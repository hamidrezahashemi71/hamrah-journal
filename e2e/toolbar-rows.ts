import { expect, type Locator, type Page } from '@playwright/test'

type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

async function boxOf(control: Locator, name: string): Promise<Box> {
  const box = await control.boundingBox()
  expect(box, `${name} is laid out`).not.toBeNull()
  return box ?? { x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN }
}

const centre = (box: Box): number => box.y + box.height / 2
const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values)

/**
 * **The top bar of a page at a width** (UX-14 item 3, D-1199): the back step, the magnifier and the reload on the bar's
 * one row; the page's own presses on that row (`same`), or on a row of their own under it (`below`) — every one of them
 * in view, and the page never scrolling sideways. Read as boxes, so it holds in both directions.
 */
export async function expectToolbarRows(page: Page, presses: readonly Locator[], where: 'same' | 'below'): Promise<void> {
  const bar = await Promise.all([
    boxOf(page.locator('[data-toolbar] [data-back]'), 'the back step'),
    boxOf(page.locator('[data-toolbar] [data-search-open]'), 'the magnifier'),
    boxOf(page.locator('[data-toolbar] [data-reload]'), 'the reload'),
  ])
  for (const press of presses) await expect(press).toBeInViewport()
  const own = await Promise.all(presses.map((press, at) => boxOf(press, `the page's press ${String(at + 1)}`)))
  expect(spread(bar.map(centre)), 'the back step, the magnifier and the reload on one row').toBeLessThan(4)
  expect(spread(own.map(centre)), 'the page’s own presses on one row').toBeLessThan(4)
  if (where === 'same') expect(spread([...bar, ...own].map(centre)), 'the page’s presses on the bar’s row').toBeLessThan(4)
  else expect(Math.min(...own.map((box) => box.y)), 'the page’s presses on a row under the bar’s').toBeGreaterThanOrEqual(Math.max(...bar.map((box) => box.y + box.height)))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true)
}
