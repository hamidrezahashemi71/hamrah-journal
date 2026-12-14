import { chooseLanguage, LANGUAGES } from '../../../app/chooseLanguage.ts'
import { LANGUAGE_NAMES } from '../../../app/language.ts'
import { useLanguage, useWords } from '../../../app/locale/useWords.ts'
import { THEMES } from '../../../app/theme.ts'
import { useTheme } from '../../../app/useTheme.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import styles from '../Settings.module.css'

/**
 * **Settings → «ژورنال» → the theme and the language** (UX-6B, owner's ruling 2026-10-29, D-821): the same two
 * preferences the toolbar offers on every screen (D-187), here too so a search finds them — and the only place in a narrow
 * window, where they leave the bar (D-1182) — one store each, so the two places never disagree. They act as pressed,
 * outside the category's «ذخیره»: a theme you must save before you can see it is worse, and a language reloads the page.
 * One radio per theme of `shared/theme.ts`'s list (THEME-1, D-1021).
 */
export function ThemeBlock() {
  const words = useWords(COMMON_WORDS).preferences
  const [current, choose] = useTheme()
  return (
    <fieldset className={`${styles.section} ${styles.levels}`} data-theme-settings>
      <legend className={styles.legend}>{words.theme}</legend>
      {THEMES.map((theme) => (
        <label key={theme} className={styles.tick}>
          <input type="radio" name="settings-theme" checked={current === theme} data-theme-choice={theme} onChange={() => { choose(theme) }} />
          <span>{words[theme]}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function LanguageBlock() {
  const words = useWords(COMMON_WORDS).preferences
  const current = useLanguage()
  return (
    <fieldset className={`${styles.section} ${styles.levels}`} data-language-settings>
      <legend className={styles.legend}>{words.language}</legend>
      {LANGUAGES.map((language) => (
        <label key={language} className={styles.tick}>
          <input type="radio" name="settings-language" checked={current === language} data-language-choice={language} onChange={() => { chooseLanguage(current, language) }} />
          <span lang={language}>{LANGUAGE_NAMES[language]}</span>
        </label>
      ))}
    </fieldset>
  )
}
