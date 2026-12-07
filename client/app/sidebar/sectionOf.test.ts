import { describe, expect, it } from 'vitest'

import { parseRoute } from '../routes.ts'
import { sectionOf } from './sectionOf.ts'

/** The sidebar's current item, over every route the parser can produce (`scope-warden`'s redirect, UX-1). */
describe('sectionOf', () => {
  it.each([
    ['#/accounts/00000000-0000-4000-8000-000000000001/2026-10?day=2026-10-09', 'journal'],
    ['#/accounts/00000000-0000-4000-8000-000000000001/2026-10', 'journal'],
    ['#/accounts', 'accounts'],
    ['#/accounts?backups', 'accounts'],
    ['#/backups', 'backups'],
    ['#/settings/backup', 'backups'],
    ['#/settings', 'settings'],
    ['#/settings/journal?account=x', 'settings'],
    ['#/', 'accounts'],
    ['#/archived', 'accounts'], // UX-11 item 25: reached from «حساب‌ها», marked as it
    ['#/terminal', 'terminal'],
    ['#/stats?account=x', 'stats'],
    ['#/complete?account=x&from=2026-10-01&to=2026-10-31', 'stats'], // PLAYS-1B: «تکمیل داده‌ها» is reached from «آمار», marked as it
    ['#/lessons', 'lessons'],
    ['#/search?account=x&q=gold', null], // SEARCH-1: the magnifier and Ctrl+K reach it, no rail item marks it
    ['#/nowhere', null],
  ] as const)('%s is %s', (hash, section) => {
    expect(sectionOf(parseRoute(hash))).toBe(section)
  })
})
