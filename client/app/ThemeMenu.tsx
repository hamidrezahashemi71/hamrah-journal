import * as Menu from '@radix-ui/react-dropdown-menu'

import { Button, Tooltip } from '../design/index.ts'
// The card «…»'s own list (D-595), so the two menus of the app read as one family. Here rather than a shelf piece of its
// own: one caller, and the shelf takes a single-choice menu only when a second one exists (THEME-1, scope-warden).
import styles from '../design/HeaderMenu.module.css'
import { themeOf, THEMES, type Theme } from './theme.ts'
import { THEME_ICON, ThemeIcon } from './ThemeIcon.tsx'
import { useTheme } from './useTheme.ts'

/**
 * **The theme control** — `PHASE4_SHELL_AND_POLISH_SPEC.md` §4, beside the language control in every toolbar. **A menu
 * of the three themes since THEME-1** (his ruling, 2026-11-19, D-1023): with a third theme a two-way button could no
 * longer say where a press goes, so one press opens the list and one picks — direct to any theme, the one in force
 * ticked (`aria-checked`, and ✓ — never colour alone).
 *
 * **It switches live, where the language reloads**, and the difference is not inconsistency. The language is
 * one value read before the first render that sets `<html lang>`, `<html dir>`, Radix's provider and every
 * word at once, so a live switch would need a second reader to keep four things in step (D-145, D-169). The
 * theme has a single reader — the `data-theme` attribute, which the palette answers on its own — so there is
 * nothing for a reload to protect and no reason to make him lose his place to change a colour.
 *
 * **Until he chooses, it follows the operating system**, and keeps following it: the media query is watched,
 * so a machine that switches at sunset switches the journal with it. The first choice ends that, because it
 * is an explicit choice (`readTheme` returning `null` is what "he has not said" looks like). The system can only
 * ask for dark or light; «طلوع» is his choice or nothing.
 *
 * **A refused write changes nothing on screen.** If storage is blocked, applying the theme anyway would give
 * him a light app that is dark again on the next load, with no way to tell why.
 *
 * The button is the one it always was — a ghost `sm` with the theme in force drawn on it (UX-3, D-441) — named «ظاهر»
 * with the same word as its tooltip; `aria-haspopup` and `aria-expanded` are Radix's. Portalled, as the card's menu is:
 * a toolbar is never inside a modal `<dialog>`.
 */
export function ThemeMenu({ label, names }: { label: string; names: Readonly<Record<Theme, string>> }) {
  // One store with Settings → «ژورنال»'s choice (UX-6B, D-821): it follows the system until a choice, and applies.
  const [current, choose] = useTheme()

  return (
    <Menu.Root modal={false}>
      <Tooltip text={label}>
        <Menu.Trigger asChild>
          <Button size="sm" variant="ghost" aria-label={label} data-theme-menu data-theme-icon={THEME_ICON[current]}>
            <ThemeIcon theme={current} />
          </Button>
        </Menu.Trigger>
      </Tooltip>
      <Menu.Portal>
        <Menu.Content className={styles.content} align="end" sideOffset={4} collisionPadding={8} data-theme-menu-content>
          <Menu.RadioGroup value={current} onValueChange={(value) => { choose(themeOf(value) ?? current) }}>
            {THEMES.map((theme) => (
              <Menu.RadioItem key={theme} value={theme} className={styles.item} data-theme-choice={theme}>
                <span className={styles.tick} aria-hidden="true">{theme === current ? '✓' : ''}</span>
                {names[theme]}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
