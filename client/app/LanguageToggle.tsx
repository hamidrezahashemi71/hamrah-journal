import { Fragment } from 'react'

import { Button } from '../design/index.ts'
import { LANGUAGE_NAMES, writeLanguage, type Language } from './language.ts'
import { useLanguage } from './locale/useWords.ts'

const LANGUAGES: readonly Language[] = ['fa', 'en']

/**
 * **The language control** — `accounts.language` in `FARSI_COPY_REVIEW.md` §10, built on 12b-3 by the owner's
 * ruling after planning found that 12b-2 had not built it (D-158).
 *
 * On the accounts toolbar until 13b moves it beside the theme toggle (phase 4 spec, Part B §5). It takes its label
 * from the caller, so moving it takes no feature's words with it.
 *
 * **Choosing writes the preference and reloads.** The language is one value, read once before the first render,
 * that sets `<html lang dir>`, Radix's direction and every word together (D-145, D-163); switching it live would
 * need a second reader to keep those in step. A draft being written survives the reload, as it survives any other
 * (D-065). A write the browser refuses changes nothing, rather than reloading into the same language.
 *
 * Each name is in its own script and carries its own `lang`, so `فارسی` is read out in Farsi on an English page.
 */
export function LanguageToggle({ label }: { label: string }) {
  const current = useLanguage()

  function choose(language: Language): void {
    if (language === current) return
    if (writeLanguage(() => window.localStorage, language)) window.location.reload()
  }

  return (
    <span role="group" aria-label={label}>
      <span aria-hidden="true">{label}: </span>
      {LANGUAGES.map((language, index) => (
        <Fragment key={language}>
          {index > 0 && ' / '}
          <Button
            size="sm"
            variant={language === current ? 'secondary' : 'ghost'}
            lang={language}
            aria-pressed={language === current}
            onClick={() => { choose(language) }}
          >
            {LANGUAGE_NAMES[language]}
          </Button>
        </Fragment>
      ))}
    </span>
  )
}
