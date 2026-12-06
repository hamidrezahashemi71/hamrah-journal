import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Account } from '../../../shared/schemas/account.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { settingsAccountOf, SettingsUnknownAccount } from './settingsAccount.tsx'

/**
 * **Which account Settings is about** (BATCH 7 session 3, item 00; the owner's word of 2026-12-06): the one its address
 * names — an archived one included, as its picker lists them — and an address naming NONE of his accounts is SAID, never
 * answered with another account's settings (it drew the first open one). With no address, the sidebar's account, else the
 * first open one, as before.
 */
const account = (id: string, archived = false): Account => ({ id, archived_at: archived ? '2026-11-01T10:00:00+03:30' : null } as unknown as Account)
const OLDEST = account('acct-oldest')
const MINE = account('acct-mine')
const SHELVED = account('acct-shelved', true)
const ALL = [OLDEST, MINE, SHELVED]

describe('the account Settings is about', () => {
  it('is the one the address names — an archived one too, as the picker lists it', () => {
    expect(settingsAccountOf(ALL, 'acct-mine', null)).toBe(MINE)
    expect(settingsAccountOf(ALL, 'acct-shelved', 'acct-mine')).toBe(SHELVED)
  })

  it('with no address, is the sidebar\'s — an archived one too — else the first open one', () => {
    expect(settingsAccountOf(ALL, null, 'acct-mine')).toBe(MINE)
    expect(settingsAccountOf(ALL, null, 'acct-shelved')).toBe(SHELVED)
    expect(settingsAccountOf(ALL, null, null)).toBe(OLDEST)
    expect(settingsAccountOf(ALL, null, 'acct-gone')).toBe(OLDEST)
  })

  it('is NONE of his accounts when the address names an account the list does not hold — never the first', () => {
    expect(settingsAccountOf(ALL, 'acct-made-in-another-tab', null)).toBe('unknown')
    expect(settingsAccountOf(ALL, 'acct-made-in-another-tab', 'acct-mine')).toBe('unknown')
    expect(settingsAccountOf([], 'acct-mine', null)).toBe('unknown')
  })

  it('is not known while the list is on its way, and is nothing with no account at all', () => {
    expect(settingsAccountOf(null, 'acct-mine', null)).toBeNull()
    expect(settingsAccountOf(null, null, null)).toBeNull()
    expect(settingsAccountOf([], null, null)).toBeNull()
  })
})

describe('a per-account category for an address naming none of his accounts', () => {
  const draw = (language: 'en' | 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(SettingsUnknownAccount)))

  it('says so in one quiet line, with the way back to his accounts — and no account picker', () => {
    const markup = draw('en')
    expect(markup).toContain('data-settings-unknown-account')
    expect(markup.replace(/<[^>]+>/g, '|').split('|').filter((part) => part !== '')).toEqual(['No account of yours has this address.', 'Back to accounts'])
    expect(markup).not.toMatch(/data-settings-account|<select/)
  })

  it('in Farsi too', () => {
    const markup = draw('fa')
    expect(markup).toContain('هیچ‌یک از حساب‌های شما این نشانی را ندارد.')
    expect(markup).toContain('بازگشت به حساب‌ها')
  })
})
