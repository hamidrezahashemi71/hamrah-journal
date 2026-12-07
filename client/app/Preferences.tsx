import { COMMON_WORDS } from '../design/locale/index.ts'
import { SearchButton } from '../features/search/index.ts'
import { ModeSwitch } from '../features/sim-switch/ModeSwitch.tsx'
import { LanguageToggle } from './LanguageToggle.tsx'
import { ReloadButton } from './ReloadButton.tsx'
import { ThemeMenu } from './ThemeMenu.tsx'
import { useWords } from './locale/useWords.ts'
import styles from './Preferences.module.css'

/**
 * **The two app preferences, together** — `PHASE4_SHELL_AND_POLISH_SPEC.md` §5.
 *
 * The language control worked and he still could not find it (*«هنوز نمیبینم»*): it was inside the Accounts
 * page, which is a screen you visit, not a place you look for a setting. Theme and language are one pair of
 * app preferences, so they sit together, in the toolbar, on every screen.
 *
 * **Provided once, through `ToolbarEndContext` in `App.tsx`, rather than passed to four toolbars.** A fifth
 * screen cannot forget it — D-176's argument for the column wrapper, applied to the pair. And it is in
 * *every* toolbar rather than only the journal's for a plain reason: with no accounts yet the app lands on
 * the accounts screen, and a first-run journal must not be a journal whose language cannot be changed.
 *
 * Compact by design, and more so since UX-3 (D-441): one icon button and one small select, no labelled rows — the icon
 * button opens the three themes since THEME-1 (D-1023). The column is 600px and the toolbar lives inside it.
 */
export function Preferences() {
  const words = useWords(COMMON_WORDS).preferences

  return (
    <span className={styles.preferences}>
      {/* «جست‌وجو», first (SEARCH-1 D8, D-1177): the magnifier, on every page. */}
      <SearchButton />
      {/* «کار | شبیه‌ساز» (SIM-3, D-750): in his journal's window only — nothing on the simulator's own page. */}
      <ModeSwitch />
      {/* WRAP-1 item 5: «بارگذاری دوباره», in the same row as the pair. */}
      <ReloadButton label={words.reload} />
      <ThemeMenu label={words.theme} names={{ dark: words.dark, light: words.light, sunrise: words.sunrise }} />
      <LanguageToggle label={words.language} />
    </span>
  )
}
