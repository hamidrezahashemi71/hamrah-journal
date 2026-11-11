import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { describe, expect, it } from 'vitest'

import { filesUnder, ROOT } from '../../../shared/source-files.ts'
import { compareLocales } from './parity.ts'

/**
 * **A missing translation fails the build** — spec §8's key-parity guard (D-152).
 *
 * Two halves. The rule itself, `compareLocales`, is proven on fixtures here: each shape of disagreement must
 * be named, by its key path. Then every real `locale/en.ts` in `client/` is paired with its `locale/fa.ts`
 * and held to the rule.
 *
 * **Cannot see, said plainly:** on 12b there are no real pairs yet — extraction is 12b-2 — so the second
 * half walks nothing today, and it says how many it found in its own name. It goes non-vacuous with the
 * first pair. It also cannot tell whether the Farsi is *good*: that is the owner's review (spec §9).
 */

describe('compareLocales', () => {
  const en = { title: 'Accounts', empty: { heading: 'No accounts yet' }, count: (n: string) => `${n} cards` }

  it('finds nothing wrong with two locales that say the same things', () => {
    expect(compareLocales(en, { title: 'حساب‌ها', empty: { heading: 'هنوز حسابی نیست' }, count: (n: string) => `${n} کارت` })).toEqual([])
  })

  it('names a key with no Farsi, by its path', () => {
    expect(compareLocales(en, { title: 'حساب‌ها', empty: {}, count: (n: string) => n })).toEqual(['"empty.heading" has no Farsi'])
  })

  it('names a key that exists only in Farsi', () => {
    const fa = { title: 'حساب‌ها', empty: { heading: 'هنوز حسابی نیست', extra: 'اضافه' }, count: (n: string) => n }
    expect(compareLocales(en, fa)).toEqual(['"empty.extra" is in Farsi and not in English'])
  })

  it('names a sentence whose Farsi takes a different number of figures', () => {
    const fa = { title: 'حساب‌ها', empty: { heading: 'هنوز حسابی نیست' }, count: () => 'کارت' }
    expect(compareLocales(en, fa)).toEqual(['"count" takes 1 figure(s) in English and 0 in Farsi'])
  })

  it('names a word that is a sentence on one side and a string on the other', () => {
    const fa = { title: 'حساب‌ها', empty: { heading: 'هنوز حسابی نیست' }, count: 'کارت' }
    expect(compareLocales(en, fa)).toEqual(['"count" is a function in English and a string in Farsi'])
  })

  it('names an empty string on either side — an empty label is a missing one', () => {
    expect(compareLocales({ a: 'Save' }, { a: ' ' })).toEqual(['"a" is empty in Farsi'])
    expect(compareLocales({ a: '' }, { a: 'ذخیره' })).toEqual(['"a" is empty in English'])
  })

  /** The fallback the rule exists to forbid, and the one a type cannot see: it type-checks perfectly. */
  it('names English pasted into the Farsi file', () => {
    expect(compareLocales({ a: 'Save changes' }, { a: 'Save changes' })).toEqual([
      '"a" is the English text in the Farsi file: "Save changes"',
    ])
  })

  it('allows the Latin tokens he reads the same way in both languages', () => {
    expect(compareLocales({ rr: 'R:R', time: 'HH:MM' }, { rr: 'R:R', time: 'HH:MM' })).toEqual([])
  })

  it('names something that is not a word at all', () => {
    expect(compareLocales({ a: ['x'] }, { a: ['x'] })).toEqual([
      'en "a" is an array, not a word, a sentence or a group of them',
      'fa "a" is an array, not a word, a sentence or a group of them',
    ])
  })
})

const englishFiles = filesUnder('client', ['.ts']).filter((path) => path.endsWith('/locale/en.ts'))
const farsiFiles = filesUnder('client', ['.ts']).filter((path) => path.endsWith('/locale/fa.ts'))

describe(`every locale pair in client/ (${String(englishFiles.length)} found)`, () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has a Farsi file beside every English one, and an English file beside every Farsi one', () => {
    const orphans = [
      ...englishFiles.filter((path) => !existsSync(join(ROOT, path.replace(/en\.ts$/, 'fa.ts')))).map((path) => `${path} has no fa.ts`),
      ...farsiFiles.filter((path) => !existsSync(join(ROOT, path.replace(/fa\.ts$/, 'en.ts')))).map((path) => `${path} has no en.ts`),
    ]
    expect(orphans).toEqual([])
  }, 60_000)

  it.each(englishFiles)('%s says what its fa.ts says', async (path) => {
    const load = async (file: string): Promise<unknown> =>
      ((await import(pathToFileURL(join(ROOT, file)).href)) as { default: unknown }).default
    expect(compareLocales(await load(path), await load(path.replace(/en\.ts$/, 'fa.ts')))).toEqual([])
  })
})
