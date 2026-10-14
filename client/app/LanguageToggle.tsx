import * as Select from '@radix-ui/react-select'

import { LANGUAGE_CODES, LANGUAGE_NAMES, writeLanguage, type Language } from './language.ts'
import { reportAppLanguage } from '../features/settings/telegram/api.ts'
import { useLanguage } from './locale/useWords.ts'
import styles from './LanguageToggle.module.css'

const LANGUAGES: readonly Language[] = ['fa', 'en']

/**
 * **The language control** — `accounts.language` in `FARSI_COPY_REVIEW.md` §10, built on 12b-3 by the owner's
 * ruling after planning found that 12b-2 had not built it (D-158); moved on 13b into `Preferences`, beside the theme
 * control in every toolbar (phase 4 spec §5).
 *
 * **One compact select since UX-3 (D-441)** — it was two buttons and a slash, in a toolbar 600px wide. Closed, it shows
 * the code of the language in force (`FA` / `EN`); open, each language named in its own script and carrying its own
 * `lang`, so `فارسی` is read out in Farsi on an English page. **No flags**: a flag names a country, not a language.
 * The label is the control's accessible name and is not printed.
 *
 * Built on Radix's select directly, not on `design/SelectMenu`: that one is a form field — full width, the value's
 * label shown closed — and must not become "the select component" (D-182, D-189; `scope-warden`). A native `<select>`
 * cannot show one text closed and another open. No portal, for `SelectMenu`'s reason; direction is the
 * `DirectionProvider`'s.
 *
 * **Choosing writes the preference and reloads.** The language is one value, read once before the first render,
 * that sets `<html lang dir>`, Radix's direction and every word together (D-145, D-163); switching it live would
 * need a second reader to keep those in step. A draft being written survives the reload, as it survives any other
 * (D-065). A write the browser refuses changes nothing, rather than reloading into the same language.
 */
export function LanguageToggle({ label }: { label: string }) {
  const current = useLanguage()

  function choose(value: string): void {
    // Parsed, not trusted: only a language on offer, other than the one in force, is a choice.
    const language = LANGUAGES.find((offered) => offered === value)
    if (language === undefined || language === current) return
    // Telegram's «زبان فعلی اپ» follows the switch (WRAP-2): told first, then the reload — whatever its answer.
    if (writeLanguage(() => window.localStorage, language)) void reportAppLanguage(language).finally(() => { window.location.reload() })
  }

  return (
    <Select.Root value={current} onValueChange={choose}>
      <Select.Trigger aria-label={label} className={styles.trigger} data-language={current}>
        <Select.Value>
          <span data-language-code>{LANGUAGE_CODES[current]}</span>
        </Select.Value>
        <Select.Icon aria-hidden className={styles.icon}>
          ▾
        </Select.Icon>
      </Select.Trigger>
      <Select.Content position="popper" align="end" sideOffset={4} className={styles.content}>
        <Select.Viewport className={styles.viewport}>
          {LANGUAGES.map((language) => (
            <Select.Item key={language} value={language} lang={language} className={styles.item}>
              <Select.ItemText>{LANGUAGE_NAMES[language]}</Select.ItemText>
            </Select.Item>
          ))}
        </Select.Viewport>
      </Select.Content>
    </Select.Root>
  )
}
