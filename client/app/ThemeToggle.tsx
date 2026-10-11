import { useEffect, useState } from 'react'

import { Button } from '../design/index.ts'
import { applyTheme, prefersLight, readTheme, resolveTheme, writeTheme, type Theme } from './theme.ts'
import { ThemeIcon } from './ThemeIcon.tsx'

/**
 * **The theme control** — `PHASE4_SHELL_AND_POLISH_SPEC.md` §4, beside the language control in every toolbar.
 *
 * **It switches live, where the language reloads**, and the difference is not inconsistency. The language is
 * one value read before the first render that sets `<html lang>`, `<html dir>`, Radix's provider and every
 * word at once, so a live switch would need a second reader to keep four things in step (D-145, D-169). The
 * theme has a single reader — the `data-theme` attribute, which the palette answers on its own — so there is
 * nothing for a reload to protect and no reason to make him lose his place to change a colour.
 *
 * **Until he chooses, it follows the operating system**, and keeps following it: the media query is watched,
 * so a machine that switches at sunset switches the journal with it. The first press ends that, because it
 * is an explicit choice (`readTheme` returning `null` is what "he has not said" looks like).
 *
 * **A refused write changes nothing on screen.** If storage is blocked, applying the theme anyway would give
 * him a light app that is dark again on the next load, with no way to tell why.
 *
 * **One icon button since UX-3 (D-441)** — it was two buttons, one pressed. A moon while the app is dark, a sun while
 * it is light: only the theme in force is drawn, and a press switches to the other. So the button is named for what
 * the press does (`switchTo`), in the language in force, and the same words are its tooltip; there is no
 * `aria-pressed`, because the name already says which way it goes.
 */
export function ThemeToggle({ switchTo }: { switchTo: Readonly<Record<Theme, string>> }) {
  const [stored, setStored] = useState<Theme | null>(() => readTheme(() => window.localStorage))
  const [systemLight, setSystemLight] = useState(prefersLight)

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)')
    const follow = (event: MediaQueryListEvent): void => { setSystemLight(event.matches) }
    query.addEventListener('change', follow)
    return () => { query.removeEventListener('change', follow) }
  }, [])

  // Derived during render, not copied into state by an effect (`rerender-derived-state-no-effect`).
  const current = resolveTheme(stored, systemLight)

  // The attribute is the side effect, and `applyTheme` is its one writer — `main.tsx` sets the same value
  // before the first render, so this only ever re-states it or moves it.
  useEffect(() => { applyTheme(current) }, [current])

  const other: Theme = current === 'dark' ? 'light' : 'dark'

  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={switchTo[other]}
      title={switchTo[other]}
      data-theme-icon={current === 'dark' ? 'moon' : 'sun'}
      onClick={() => {
        if (writeTheme(() => window.localStorage, other)) setStored(other)
      }}
    >
      <ThemeIcon theme={current} />
    </Button>
  )
}
