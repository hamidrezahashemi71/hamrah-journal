import { expect, test } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../../client/app/language.ts'
import { THEME_STORAGE_KEY, type Theme } from '../../client/app/theme.ts'
import { HARNESS_PINS } from '../../e2e/harness-pins.ts'
import { FIXTURE, readFixtureFacts } from '../fixture/facts.ts'

/**
 * **Every route of the fixture journal, as a picture** (OPT-0 §7(a)). The page's clock is the fixture's frozen instant
 * and the server's too (`frozen-clock.ts`), so two runs of the same code draw the same pixels. The harness pins
 * (`e2e/harness-pins.ts`) keep the mood picker, the balance veil and the sweep question from opening by themselves.
 */
const facts = readFixtureFacts()
const account = facts.accountId
const month = FIXTURE.day.slice(0, 7)

const FULL: readonly (readonly [string, string])[] = [
  ['day-30-cards', `#/accounts/${account}/${month}?day=${FIXTURE.day}`],
  ['day-empty', `#/accounts/${account}/${month}?day=2026-11-05`],
  ['stats', `#/stats?account=${account}`],
  ['settings-account', `#/settings/account?account=${account}`],
]
const ONCE: readonly (readonly [string, string])[] = [
  ['accounts', '#/accounts'],
  ['archived', '#/archived'],
  ['terminal', `#/terminal?account=${account}`],
  ['lessons', '#/lessons'],
  // «جست‌وجو» (SEARCH-1 commit 5, D-1177): a word the fixture's notes and plans hold, so the groups and the marks are drawn.
  ['search', `#/search?account=${account}&q=London`],
  ['not-found', '#/no-such-place'],
]

interface Shot { readonly name: string; readonly hash: string; readonly theme: Theme; readonly language: 'fa' | 'en'; readonly width: 1280 | 390 }
const shots: Shot[] = [
  ...FULL.flatMap(([name, hash]) =>
    (['dark', 'light'] as const).flatMap((theme) => (['fa', 'en'] as const).flatMap((language) => ([1280, 390] as const).map((width) => ({ name, hash, theme, language, width }))))),
  // «طلوع» (THEME-1, D-1021): the same four routes at 1280 only — a theme changes no geometry (scope-warden's cut).
  ...FULL.flatMap(([name, hash]) => (['fa', 'en'] as const).map((language) => ({ name, hash, theme: 'sunrise' as const, language, width: 1280 as const }))),
  ...ONCE.map(([name, hash]) => ({ name, hash, theme: 'dark' as const, language: 'fa' as const, width: 1280 as const })),
]

for (const shot of shots) {
  const id = `${shot.name}-${shot.theme}-${shot.language}-${String(shot.width)}`
  test(id, async ({ browser }) => {
    const context = await browser.newContext({
      // The system can only ask for dark or light; «طلوع» is a dark ground, chosen through the stored theme below.
      viewport: { width: shot.width, height: 900 }, deviceScaleFactor: 1, colorScheme: shot.theme === 'light' ? 'light' : 'dark',
      locale: 'en-US', timezoneId: 'Asia/Tehran', serviceWorkers: 'block',
    })
    const storage = [{ name: LANGUAGE_STORAGE_KEY, value: shot.language }, { name: THEME_STORAGE_KEY, value: shot.theme }, ...HARNESS_PINS]
    await context.addInitScript((entries) => {
      for (const { name, value } of entries) window.localStorage.setItem(name, value)
    }, storage)
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date(FIXTURE.frozenAt))
    await page.goto(`${process.env.OPT_VISUAL_URL ?? ''}/${shot.hash}`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => { await document.fonts.ready })
    await expect(page).toHaveScreenshot(`${id}.png`, { fullPage: true })
    await context.close()
  })
}
