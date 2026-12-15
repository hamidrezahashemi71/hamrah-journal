import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { MANIFESTS } from '../../../shared/modules/registry.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ModulesTable } from './ModulesBlock.tsx'
import { rowsOf, type ExecutorRead } from './rows.ts'

/**
 * **«افزونه‌ها» as markup** (MOD-1, D-1058; no DOM layer here, D-034): every area a row with its name, every cell says
 * something in both languages, hosts and versions isolated left to right, and the two notes where they belong.
 */
const html = (executor: ExecutorRead, language: Language): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(ModulesTable, { rows: rowsOf(MANIFESTS, executor) })))

const cells = (markup: string): string[] => [...markup.matchAll(/<td data-cell="[a-z]+">(.*?)<\/td>/g)].map((match) => match[1] ?? '')

describe('the modules list', () => {
  it('draws one row per area, none of its cells empty, in both languages', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html({ state: 'read', login: 53196379, version: '1.02' }, language)
      expect([...markup.matchAll(/data-module="([a-z-]+)"/g)].map((match) => match[1])).toEqual(MANIFESTS.map((one) => one.id))
      const all = cells(markup)
      expect(all).toHaveLength(MANIFESTS.length * 3)
      expect(all.filter((cell) => cell.replace(/<[^>]+>/g, '').trim() === '')).toEqual([])
    }
  })

  it('says each host and version left to right, the executor’s with its login', () => {
    const markup = html({ state: 'read', login: 53196379, version: '1.02' }, 'fa')
    expect(markup).toMatch(/<bdi dir="ltr" class="[^"]*line[^"]*">api\.anthropic\.com<\/bdi>/)
    expect(markup).toMatch(/<bdi dir="ltr" class="[^"]*line[^"]*">api\.telegram\.org<\/bdi>/)
    expect(markup).toContain('<bdi dir="ltr">1.02 · 53196379</bdi>')
    expect(markup).toContain('<bdi dir="ltr">1.02</bdi> یا بالاتر')
    expect(markup).toContain('از راه پراکسی شما')
    expect(markup).toContain('پوش خود متاتریدر')
  })

  it('says the one part that is switched on per account, and where — no longer that none can be (SCAN-1, §173 row 5)', () => {
    expect(html({ state: 'no-account' }, 'en')).toContain('Market snapshot is switched on per account in Settings → Account; every other part is part of the core.')
    expect(html({ state: 'no-account' }, 'fa')).toContain('«تصویر بازار» برای هر حساب در تنظیمات ← حساب روشن می‌شود')
    for (const language of ['en', 'fa'] as const) expect(html({ state: 'no-account' }, language)).not.toMatch(/none can be switched off|هیچ‌کدام خاموش نمی‌شود/)
  })

  it('says why a version is missing, never a blank', () => {
    const markup = html({ state: 'read', login: 53196379, version: null }, 'en')
    expect(markup).toContain('not running in MetaTrader on <bdi dir="ltr">53196379</bdi>')
    expect(markup).toContain('data-seen="reports-none">reports no version')
    expect(markup).toContain('data-seen="not-read">not read by the journal')
    expect(html({ state: 'no-account' }, 'en')).toContain('data-seen="no-account">no account')
  })
})
