import { expect, test } from '@playwright/test'

/**
 * One spec, one question: does the app actually come up?
 *
 * On day 5 it did not. a feature's `api.ts` imported a module that Vite served at
 * `/api/client.ts`, which the dev proxy forwarded to the backend, which 404'd it. The module
 * graph broke, React never mounted, and the page was white — while `tsc`, `eslint`, 403 unit and
 * integration tests, and `pnpm build` were all green, because none of them opens a browser.
 *
 * The console assertion is the one that matters. A blank page still returns HTTP 200, so
 * checking the response tells you nothing; the failure only ever showed up as an error in the
 * console and an empty root element.
 */
test('the app mounts with no console errors', async ({ page }) => {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
  })

  await page.goto('/')

  // Something real rendered into the root, rather than an empty div behind a 200.
  await expect(page.locator('#root')).not.toBeEmpty()

  expect(pageErrors, 'uncaught exceptions while loading the app').toEqual([])
  expect(consoleErrors, 'console errors while loading the app').toEqual([])
})
