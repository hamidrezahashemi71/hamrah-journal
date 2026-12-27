import { createHash } from 'node:crypto'

import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../../../shared/scan/door-consent.ts'
import { SCAN_WORDS } from '../locale/index.ts'

/**
 * **Each door's consent line is held to its own version** (SCAN-2, D-1263; `consent-line.test.ts`'s rule): a digest of the line
 * as drawn, in each language, under the version the journal records with his press. To change a line: raise its version, pin
 * the new digests beside the old — never edit an old pin of a line he has consented to.
 */
interface Pin { readonly en: string; readonly fa: string }
const PASTE: Readonly<Record<number, Pin>> = {
  1: { en: '9f4addd7d8c18d153f2cbf48f1ef13fd7da19e872a4be60de5708a56e7f99403', fa: '287708cdaad8ee968133ab622a0b38d0e991af748be0a0471805ac9ab14dd963' },
}
const FILES: Readonly<Record<number, Pin>> = {
  1: { en: '1fd23ccd6a7c107168d00aad573cdf1e16f14c3ed9cf49d7c049ed18c509a5eb', fa: '6f15d156b7f1b60f9577deff350cd3522aaa3655ce7d04f91d0bf4e9e5c62c96' },
}

const LINES = {
  paste: (language: 'en' | 'fa') => SCAN_WORDS[language].doors.pasteLine(),
  files: (language: 'en' | 'fa') => SCAN_WORDS[language].doors.filesLine('{folder}'),
}
const drawn = (door: keyof typeof LINES, language: 'en' | 'fa'): string => renderToStaticMarkup(createElement(Fragment, null, LINES[door](language)))
const digestsOf = (door: keyof typeof LINES): Pin => {
  const of = (language: 'en' | 'fa'): string => createHash('sha256').update(drawn(door, language), 'utf8').digest('hex')
  return { en: of('en'), fa: of('fa') }
}

describe('the two consent lines', () => {
  it('are exactly the texts pinned under their versions — a changed line needs a new version', () => {
    expect(digestsOf('paste')).toEqual(PASTE[PASTE_CONSENT_VERSION])
    expect(digestsOf('files')).toEqual(FILES[FILE_CONSENT_VERSION])
  })

  it('isolate what is Latin in them, the folder first of all, in both languages', () => {
    for (const language of ['en', 'fa'] as const) {
      expect(drawn('files', language)).toContain('<bdi dir="ltr">{folder}</bdi>')
      for (const word of ['Ctrl+V', 'HAMRAH-PLAN', '#plan']) expect(drawn('paste', language)).toContain(`<bdi dir="ltr">${word}</bdi>`)
    }
  })
})
