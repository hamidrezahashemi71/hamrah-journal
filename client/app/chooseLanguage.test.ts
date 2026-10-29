import { afterEach, describe, expect, it } from 'vitest'

import { chooseLanguage, holdLanguage, type LanguageHold } from './chooseLanguage.ts'

/**
 * **A held language is not written** (DS-2 item 00, D-822). Pure Node: with a hold standing, `chooseLanguage` hands the
 * write over instead of running it. The browser half — the question, storage untouched until «بروم», then written — is
 * `settings-categories.spec.ts`.
 */

const calls: (() => boolean)[] = []
const recorder: LanguageHold = (proceed) => { calls.push(proceed) }
let release: (() => void) | null = null

afterEach(() => {
  release?.()
  release = null
  calls.length = 0
})

describe('holdLanguage', () => {
  it('hands a new language to the hold instead of writing it', () => {
    release = holdLanguage(recorder)
    chooseLanguage('fa', 'en')
    expect(calls).toHaveLength(1)
  })

  it('asks nothing for the language in force, or for one not on offer', () => {
    release = holdLanguage(recorder)
    chooseLanguage('fa', 'fa')
    chooseLanguage('fa', 'de')
    expect(calls).toHaveLength(0)
  })

  it('a stale release does not drop a newer hold', () => {
    const first = holdLanguage(() => undefined)
    release = holdLanguage(recorder)
    first()
    chooseLanguage('en', 'fa')
    expect(calls).toHaveLength(1)
  })

  it('once released, nothing is handed to it', () => {
    holdLanguage(recorder)()
    chooseLanguage('fa', 'en')
    expect(calls).toHaveLength(0)
  })
})
