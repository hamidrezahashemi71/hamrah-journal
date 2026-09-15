import { Fragment } from 'react'

import { Button } from '../design/index.ts'
import { LANGUAGE_NAMES, writeLanguage, type Language } from './language.ts'
import { useLanguage } from './locale/useWords.ts'

const LANGUAGES: readonly Language[] = ['fa', 'en']

/**
 * **The language control** — `accounts.language` in `FARSI_COPY_REVIEW.md` §10, built on 12b-3 by the owner's
 * ruling after planning found that 12b-2 had not built it (D-158).
 *
 * **Moved on 13b** out of the Accounts page and into `Preferences`, which puts it beside the theme control in every
 * toolbar (phase 4 spec §5). It takes its label from the caller, so the move took no feature's words with it — only
 * the key moved, from `accounts.language` to `common.preferences.language`.
 *
 * The label is the group's accessible name and is no longer printed beside the buttons: two preferences, each with a
 * visible caption, is a labelled row where the spec asks for a compact control.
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
