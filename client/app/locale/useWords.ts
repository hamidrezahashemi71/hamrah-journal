import { createContext, useContext } from 'react'

import { errorText } from '../errors.ts'
import type { Language } from '../language.ts'
import { wordsFor, type Words } from './words.ts'

/**
 * **How a component reads its words** — PHASE3 spec §8, D-163.
 *
 * A feature's `locale/` holds `en.ts` and `fa.ts`; the component imports both as a `LocalePair` and asks
 * for the language in force. No central dictionary imports every feature, so adding one touches only its
 * own folder — the same shape as the card-kind registry, where a kind's words live beside its View.
 *
 * **The language arrives by context, from the one value `main.tsx` reads** — the value that also sets
 * `<html lang>` and, through `readDirection`, the direction (D-145). It is never read again per component.
 *
 * **No provider is an error, never a default.** A context defaulting to a language would render a
 * forgotten provider in that language silently — English under `fa` is exactly the missing-translation
 * failure spec §8 forbids — so the default is `null` and `useLanguage` throws.
 */

/** A feature's two locales. `fa` is held to the English shape, so a missing word is a type error. */
export interface LocalePair<T> {
  readonly en: T
  readonly fa: Words<T>
}

export { wordsFor }

export const LanguageContext = createContext<Language | null>(null)

/** The language in force. Read by the words below, and by the one control that changes it (12b-3). */
export function useLanguage(): Language {
  const language = useContext(LanguageContext)
  if (language === null) {
    throw new Error('useWords was called outside LanguageContext — main.tsx provides the language once, for the whole app')
  }
  return language
}

export function useWords<T>(pair: LocalePair<T>): Words<T> {
  return wordsFor(pair, useLanguage())
}

/**
 * What went wrong, said where it is shown: a refusal the client wrote itself (`ClientRefusal`) in the language in
 * force; any other error in its own words — a server's sentence stays English (D-159); the fallback when there is
 * no error to read.
 */
export function useErrorText(): (cause: unknown, fallback: string) => string {
  const language = useLanguage()
  return (cause, fallback) => errorText(cause, language, fallback)
}
