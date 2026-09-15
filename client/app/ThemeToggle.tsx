import { Fragment, useEffect, useState } from 'react'

import { Button } from '../design/index.ts'
import { applyTheme, prefersLight, readTheme, resolveTheme, writeTheme, type Theme } from './theme.ts'

const THEMES: readonly Theme[] = ['dark', 'light']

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
 */
export function ThemeToggle({ label, names }: { label: string; names: Readonly<Record<Theme, string>> }) {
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

  function choose(theme: Theme): void {
    if (theme === current && stored !== null) return
    if (writeTheme(() => window.localStorage, theme)) setStored(theme)
  }

  return (
    <span role="group" aria-label={label}>
      {THEMES.map((theme, index) => (
        <Fragment key={theme}>
          {index > 0 && ' '}
          <Button
            size="sm"
            variant={theme === current ? 'secondary' : 'ghost'}
            aria-pressed={theme === current}
            onClick={() => { choose(theme) }}
          >
            {names[theme]}
          </Button>
        </Fragment>
      ))}
    </span>
  )
}
