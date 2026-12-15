import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ScanSwitchView } from '../../../shared/scan/switch.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { SCAN_WORDS } from './locale/index.ts'
import type { Said } from './press.ts'
import { ScanSwitch } from './ScanBlock.tsx'

/**
 * **«تصویر بازار»'s switch as markup** (SCAN-1 commit 5, D-1195; static, no DOM layer — D-034). The box is ticked by the
 * journal's `enabled` and by nothing else: a switch left on under an OLDER line, or for a folder that has since moved, is drawn
 * off until he presses again (rule 7) — while its line names the folder as it is now. With no folder, the line is the sentence
 * that says so and the box cannot be ticked. In both languages, the folder isolated left to right.
 */
const FOLDER = 'C:\\Forex Trading\\journal-exports\\scan'
const MOVED = 'D:\\Exports\\scan'

const ON: ScanSwitchView = {
  enabled: true, writes: true, consent_version: 1, consented_at: '2026-12-15T11:40:00.000Z', consented_folder: FOLDER, current_version: 1, folder: FOLDER,
}
const NEVER: ScanSwitchView = { enabled: false, writes: false, consent_version: null, consented_at: null, consented_folder: null, current_version: 1, folder: FOLDER }
/** His switch still on, under version 1 of the line — and the journal's line is version 2 now. */
const OLDER_LINE: ScanSwitchView = { ...ON, enabled: false, current_version: 2 }
/** His switch still on, consented to a folder that is no longer the one a snapshot would be written to. */
const MOVED_FOLDER: ScanSwitchView = { ...ON, enabled: false, folder: MOVED }
const NO_FOLDER: ScanSwitchView = { ...NEVER, folder: null }

const html = (view: ScanSwitchView, language: Language, said: Said | null = null): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(ScanSwitch, { view, said, onPress: () => undefined })))

const box = (markup: string): string => /<input[^>]*data-scan-switch[^>]*>/.exec(markup)?.[0] ?? ''
const ticked = (markup: string): boolean => / checked=""/.test(box(markup))
const line = (folder: string, language: Language): string => renderToStaticMarkup(createElement(Fragment, null, SCAN_WORDS[language].line(folder)))

describe('the switch', () => {
  it('is ticked when the journal writes for the account — its name, its legend and its line, in both languages', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html(ON, language)
      expect(ticked(markup), language).toBe(true)
      expect(markup).toContain(line(FOLDER, language))
      expect(markup).toContain(SCAN_WORDS[language].switch)
    }
    expect(html(ON, 'en')).toMatch(/<legend[^>]*>Market snapshot<\/legend>/)
    expect(html(ON, 'fa')).toMatch(/<legend[^>]*>تصویر بازار<\/legend>/)
    expect(html(ON, 'fa')).toContain(`<bdi dir="ltr">${FOLDER}</bdi>`)
  })

  it('is off by default — never turned on', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html(NEVER, language)
      expect(ticked(markup), language).toBe(false)
      expect(box(markup)).not.toContain('disabled')
      expect(markup).toContain(line(FOLDER, language))
    }
  })

  it('is drawn off for a switch left on under an older line — until he presses again', () => {
    for (const language of ['en', 'fa'] as const) expect(ticked(html(OLDER_LINE, language)), language).toBe(false)
  })

  it('is drawn off for a moved folder, and its line names the folder as it is now', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html(MOVED_FOLDER, language)
      expect(ticked(markup), language).toBe(false)
      expect(markup).toContain(line(MOVED, language))
      expect(markup).not.toContain(FOLDER)
    }
  })

  it('cannot be ticked with no folder to write to, and says so in place of the line', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html(NO_FOLDER, language)
      expect(box(markup)).toContain('disabled=""')
      expect(markup).toContain(SCAN_WORDS[language].refused.NO_FOLDER)
      expect(markup).not.toContain('data-scan-line')
    }
  })
})

describe('a refused press', () => {
  it('says why under the switch, in both languages', () => {
    for (const language of ['en', 'fa'] as const) {
      const markup = html(MOVED_FOLDER, language, 'FOLDER')
      expect(markup).toContain(`role="alert" data-scan-refused="FOLDER">${SCAN_WORDS[language].refused.FOLDER}</p>`)
    }
  })

  it('says «no folder» once, never twice, when the folder is gone', () => {
    const markup = html(NO_FOLDER, 'en', 'NO_FOLDER')
    expect(markup.split(SCAN_WORDS.en.refused.NO_FOLDER)).toHaveLength(2)
    expect(markup).not.toContain('role="alert"')
  })
})
