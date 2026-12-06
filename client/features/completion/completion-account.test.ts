import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Account } from '../../../shared/schemas/account.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { completionAccountOf } from './completionAccount.tsx'
import { CompletionUnknownAccount } from './CompletionPage.tsx'

/**
 * **Which account «تکمیل داده‌ها» draws** (BATCH 7 session 3, item 00; the owner's word of 2026-12-06): the one its address
 * names — and an address naming none of his open accounts is SAID, never answered with another account's cards (it drew
 * the first). With no address, the sidebar's account, else the first open one, as before. Open accounts only, as «آمار».
 */
const account = (id: string, archived = false): Account => ({ id, archived_at: archived ? '2026-11-01T10:00:00+03:30' : null } as unknown as Account)
const OLDEST = account('acct-oldest')
const MINE = account('acct-mine')
const SHELVED = account('acct-shelved', true)
const ALL = [OLDEST, MINE, SHELVED]

describe('the account «تکمیل داده‌ها» draws', () => {
  it('is the one the address names', () => {
    expect(completionAccountOf(ALL, 'acct-mine', null)).toBe(MINE)
  })

  it('with no address, is the sidebar\'s — else the first open one', () => {
    expect(completionAccountOf(ALL, null, 'acct-mine')).toBe(MINE)
    expect(completionAccountOf(ALL, null, null)).toBe(OLDEST)
    expect(completionAccountOf(ALL, null, 'acct-gone')).toBe(OLDEST)
    expect(completionAccountOf(ALL, null, 'acct-shelved')).toBe(OLDEST)
  })

  it('is NONE of his accounts when the address names an account the list does not hold — never the first', () => {
    expect(completionAccountOf(ALL, 'acct-made-in-another-tab', null)).toBe('unknown')
    expect(completionAccountOf(ALL, 'acct-made-in-another-tab', 'acct-mine')).toBe('unknown')
    expect(completionAccountOf([], 'acct-mine', null)).toBe('unknown')
  })

  it('is none for an archived account\'s address — the page draws open accounts only', () => {
    expect(completionAccountOf(ALL, 'acct-shelved', null)).toBe('unknown')
  })

  it('is not known while the list is on its way, and is nothing with no account at all', () => {
    expect(completionAccountOf(null, 'acct-mine', null)).toBeNull()
    expect(completionAccountOf(null, null, null)).toBeNull()
    expect(completionAccountOf([], null, null)).toBeNull()
  })
})

describe('the page for an address naming none of his open accounts', () => {
  const draw = (language: 'en' | 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(CompletionUnknownAccount)))

  it('says so in the one quiet line «آمار» says it with, with the way back to his accounts — and draws no range and no cards', () => {
    const markup = draw('en')
    expect(markup).toContain('data-completion-unknown-account')
    expect(markup.replace(/<[^>]+>/g, '|').split('|').filter((part) => part !== '')).toEqual(['No open account of yours has this address.', 'Back to accounts'])
    expect(markup).not.toMatch(/data-completion-(range|remaining|empty)|type="date"/)
  })

  it('in Farsi too', () => {
    const markup = draw('fa')
    expect(markup).toContain('هیچ‌یک از حساب‌های باز شما این نشانی را ندارد.')
    expect(markup).toContain('بازگشت به حساب‌ها')
  })
})
