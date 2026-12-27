import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../../../shared/scan/door-consent.ts'
import type { PlanDoorsView } from '../../../../shared/scan/doors.ts'
import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { SCAN_WORDS } from '../locale/index.ts'
import { doorAnswerOf } from './api.ts'
import { PlanDoors, type DoorSaid } from './PlanDoorsBlock.tsx'
import { doorPressFor } from './press.ts'

/**
 * **«پلن از چت»'s two switches as markup, and what a press of each sends** (SCAN-2, D-1263; static, no DOM layer — D-034). Each
 * box is ticked by the journal's `enabled` for that door alone: one left on under an older line, or for a folder that moved, is
 * drawn off until he presses again. In both languages.
 *
 * Red-proofs, this file alone: a box ticked by the stored switch; the paste's box reading the folder's door.
 */
const FOLDER = 'C:\\Forex Trading\\journal-exports\\plan-inbox'
const NEVER: PlanDoorsView = { pastes: false, files: false, paste_consent_version: null, file_consent_version: null, enabled: { pastes: false, files: false }, login: '12345678', folder: FOLDER }
const BOTH: PlanDoorsView = { pastes: true, files: true, paste_consent_version: 1, file_consent_version: 1, enabled: { pastes: true, files: true }, login: '12345678', folder: FOLDER }
/** Both switches still on, under a line or a folder that is not today's. */
const ASK_AGAIN: PlanDoorsView = { ...BOTH, enabled: { pastes: false, files: false } }
const LANGUAGES = ['en', 'fa'] as const

const html = (view: PlanDoorsView, language: Language, said: DoorSaid | null = null): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PlanDoors, { view, said, onPress: () => undefined })))
const box = (markup: string, door: 'pastes' | 'files'): string => new RegExp(`<input[^>]*data-plan-door="${door}"[^>]*>`).exec(markup)?.[0] ?? ''
const ticked = (markup: string): boolean[] => (['pastes', 'files'] as const).map((door) => box(markup, door).includes(' checked=""'))
const drawn = (node: React.ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node))

describe('the two switches', () => {
  it('are off by default, each with its name and the line he would consent to, under one title', () => {
    for (const language of LANGUAGES) {
      const markup = html(NEVER, language)
      const words = SCAN_WORDS[language].doors
      expect(ticked(markup), language).toEqual([false, false])
      for (const text of [words.paste, words.files, drawn(words.pasteLine()), drawn(words.filesLine(FOLDER))]) expect(markup).toContain(text)
      expect(markup).not.toContain('disabled')
      expect(markup).not.toContain('role="alert"')
    }
    expect(html(NEVER, 'en')).toMatch(/<legend[^>]*>Plans from the chat<\/legend>/)
    expect(html(NEVER, 'fa')).toMatch(/<legend[^>]*>پلن از چت<\/legend>/)
  })

  it('are ticked each by its own door', () => {
    for (const language of LANGUAGES) {
      expect(ticked(html(BOTH, language))).toEqual([true, true])
      expect(ticked(html({ ...NEVER, enabled: { pastes: true, files: false } }, language))).toEqual([true, false])
      expect(ticked(html({ ...NEVER, enabled: { pastes: false, files: true } }, language))).toEqual([false, true])
    }
  })

  it('are drawn off when the line or the folder is not the one he consented to', () => {
    for (const language of LANGUAGES) expect(ticked(html(ASK_AGAIN, language)), language).toEqual([false, false])
  })

  it('with no folder: that door alone cannot be ticked, and says so once in place of its line', () => {
    for (const language of LANGUAGES) {
      const markup = html({ ...NEVER, folder: null }, language, 'NO_FOLDER')
      expect(box(markup, 'files')).toContain('disabled=""')
      expect(box(markup, 'pastes')).not.toContain('disabled')
      expect(markup.split(SCAN_WORDS[language].doors.refused.NO_FOLDER)).toHaveLength(2)
      expect(markup).not.toContain('data-plan-door-line="files"')
    }
  })

  it('say why a press was refused, in both languages', () => {
    for (const language of LANGUAGES) expect(html(NEVER, language, 'FOLDER')).toContain(`role="alert" data-plan-door-refused="FOLDER">${SCAN_WORDS[language].doors.refused.FOLDER}</p>`)
  })
})

describe('what a press sends', () => {
  it('a ticked box: OFF for its own door, and nothing else', () => {
    expect(doorPressFor(BOTH, 'pastes')).toStrictEqual({ door: 'pastes', on: false })
    expect(doorPressFor(BOTH, 'files')).toStrictEqual({ door: 'files', on: false })
  })

  it('an unticked box: ON, with its own line’s version — and the folder this screen showed, for the folder’s door', () => {
    for (const view of [NEVER, ASK_AGAIN]) {
      expect(doorPressFor(view, 'pastes')).toStrictEqual({ door: 'pastes', on: true, consent_version: PASTE_CONSENT_VERSION })
      expect(doorPressFor(view, 'files')).toStrictEqual({ door: 'files', on: true, consent_version: FILE_CONSENT_VERSION, folder: FOLDER })
    }
  })

  it('no folder: nothing for its door, and the paste as ever', () => {
    expect(doorPressFor({ ...NEVER, folder: null }, 'files')).toBeNull()
    expect(doorPressFor({ ...NEVER, folder: null }, 'pastes')).not.toBeNull()
  })
})

describe('the answer as it arrives', () => {
  const json = (body: unknown, status: number): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

  it('stored, refused by its code, or thrown', async () => {
    expect(await doorAnswerOf(json(BOTH, 200))).toStrictEqual({ state: 'stored', view: BOTH })
    for (const refused of ['CONSENT_VERSION', 'NO_FOLDER', 'FOLDER'] as const) expect(await doorAnswerOf(json({ refused }, 409))).toStrictEqual({ state: 'refused', refused })
    await expect(doorAnswerOf(json({ error: 'not found' }, 404))).rejects.toThrow('not found')
    await expect(doorAnswerOf(json({ refused: 'ELSE' }, 409))).rejects.toThrow()
  })
})
