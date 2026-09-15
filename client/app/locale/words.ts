/**
 * **The shape a locale's words must have** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §8, and D-152.
 *
 * Each feature holds a `locale/en.ts` and a `locale/fa.ts`, both with a default export. The English object
 * is the source of the shape; the Farsi one is written `satisfies Words<typeof en>`, so a missing key, an
 * extra key, or a sentence function with different parameters is a **type error** — the build fails before
 * anything renders. `parity.test.ts` checks the same at run time, because vitest does not type-check.
 *
 * Why colocated pairs rather than spec §8's one file per locale: all ~320 strings in one file would be
 * ~450 lines, and `shared/file-length.test.ts` fails a source file over 250 (D-141). A pair beside the
 * feature it speaks for also keeps CLAUDE.md rule 9 — a kind's words live in its own folder.
 *
 * **Sentences are functions** that take figures already formatted in Latin digits. Farsi does not put the
 * number where English does, and a template in the component would fix the English word order into it.
 * A function returning something other than a string — a sentence with an isolated figure in it — keeps
 * its return type.
 *
 * Nothing is extracted into a pair yet: that is 12b-2 (D-152). This file and the parity guard are the part
 * that has to exist first, so the first pair is checked the moment it is written.
 */
import type { Language } from '../language.ts'
import type { LocalePair } from './useWords.ts'

/**
 * Pure, so which language answers is a unit test rather than a render. Here rather than in `useWords.ts` (which
 * re-exports it) so that `errors.ts` can read it without importing the hook module that imports `errors.ts` (12b-3).
 */
export function wordsFor<T>(pair: LocalePair<T>, language: Language): Words<T> {
  return language === 'fa' ? pair.fa : (pair.en as Words<T>)
}

export type Words<T> = T extends string
  ? string
  : T extends (...parameters: infer P) => infer R
    ? (...parameters: P) => R extends string ? string : R
    : { readonly [K in keyof T]: Words<T[K]> }
