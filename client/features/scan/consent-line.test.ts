import { createHash } from 'node:crypto'

import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SCAN_CONSENT_VERSION } from '../../../shared/scan/consent.ts'
import { SCAN_WORDS } from './locale/index.ts'

/**
 * **The consent line is held to its version** (SCAN-1 commit 5, D-1195; the modules spec §3 rule 7; the plan's red-proof 28).
 * He consents to the line he is shown, so its English and its Farsi are pinned, by a digest of each as drawn, under the version
 * the journal records with his press (`SCAN_CONSENT_VERSION`). **Editing either text without raising the version is red**, and
 * a raised version with no pin of its own is red too: a new line is a new version, and every account's switch then shows off
 * until he presses it again. To change the line: raise the version (and the manifest's literal, `consent.test.ts`), pin the
 * new digests here beside the old — never edit an old pin.
 */
const PINNED: Readonly<Record<number, { readonly en: string; readonly fa: string }>> = {
  // Version 1 — the plan's §11 row 3, APPROVED by the owner 2026-12-15 15:10 (FARSI §173 row 3), compared to the plan's text
  // before it was pinned: the same words, the English with typographic apostrophes.
  1: {
    en: '7990c2a0df3b030a653ab42870ce146050778980720e7c6cec30773df85386fd',
    fa: '6a9d8f72b6e89801af6c92f6b14dca5c24f359b30a1adf658bfecf633737b2bb',
  },
}

/** The line as drawn, around a stand-in for the folder — the digest is of his words and the folder's isolation, not the path. */
const drawn = (language: 'en' | 'fa'): string => renderToStaticMarkup(createElement(Fragment, null, SCAN_WORDS[language].line('{folder}')))
const digestOf = (language: 'en' | 'fa'): string => createHash('sha256').update(drawn(language), 'utf8').digest('hex')

describe('the consent line', () => {
  it('has its digests pinned under the version the journal records', () => {
    expect(PINNED[SCAN_CONSENT_VERSION], `version ${String(SCAN_CONSENT_VERSION)} has no pinned line`).toBeDefined()
  })

  it('is, in English and in Farsi, exactly the text pinned under that version — a changed line needs a new version', () => {
    expect({ en: digestOf('en'), fa: digestOf('fa') }).toEqual(PINNED[SCAN_CONSENT_VERSION])
  })

  it('names the folder isolated left to right, in both languages', () => {
    for (const language of ['en', 'fa'] as const) expect(drawn(language)).toContain('<bdi dir="ltr">{folder}</bdi>')
  })
})
