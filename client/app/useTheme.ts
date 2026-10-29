import { useCallback, useEffect, useSyncExternalStore } from 'react'

import { applyTheme, prefersLight, readTheme, resolveTheme, writeTheme, type Theme } from './theme.ts'

/**
 * **The theme, one store for both of its controls** (UX-6B, D-821, amending D-187): the toolbar's button and the
 * Settings → «ژورنال» choice read the same stored value and the system's preference, so a press on one is seen by the
 * other at once — two controls, still one source of truth. Its readers subscribe to this window's own event and to the
 * system's; `applyTheme` stays the attribute's one writer, re-stating the same value from every mount.
 */
const CHANGED = 'hamrah:theme-changed'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia('(prefers-color-scheme: light)')
  window.addEventListener(CHANGED, onChange)
  query.addEventListener('change', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    query.removeEventListener('change', onChange)
  }
}

const snapshot = (): Theme => resolveTheme(readTheme(() => window.localStorage), prefersLight())

export function useTheme(): readonly [Theme, (theme: Theme) => void] {
  const current = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => { applyTheme(current) }, [current])
  const choose = useCallback((theme: Theme) => {
    // A refused write changes nothing on screen (`ThemeToggle`'s rule): a light page that is dark again on the next
    // load, with no way to tell why, is worse than a press that did nothing.
    if (writeTheme(() => window.localStorage, theme)) window.dispatchEvent(new Event(CHANGED))
  }, [])
  return [current, choose]
}
