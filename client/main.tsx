// First: zod must be told not to probe for `new Function` before any schema is built (SEC-1, D-1060).
import './app/zod-config.ts'

import { DirectionProvider } from '@radix-ui/react-direction'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './design/tokens.css'
import { App } from './app/App.tsx'
import { readDirection, readLanguage } from './app/language.ts'
import { applyTheme, prefersLight, readTheme, resolveTheme } from './app/theme.ts'
import { LanguageContext } from './app/locale/useWords.ts'
import { registerServiceWorker } from './app/service-worker.ts'
import { carryFramedPreferences } from './features/sim/framedPreferences.ts'
import { isSim } from './features/sim/simClock.ts'

const root = document.getElementById('root')
if (root === null) throw new Error('no #root element')

/**
 * Direction is set once, at the document, before the first render (PHASE3 spec §5) — and the same value
 * goes to Radix, which reads direction from its own provider and would otherwise stay `ltr` in silence.
 * It is the language's, unless the test harness has seeded an override (D-153).
 */
// The simulator's page, framed in his journal's window, opens in his language and theme (SIM-3, D-750).
if (isSim()) carryFramedPreferences(window.location.search, () => window.localStorage)
const language = readLanguage(() => window.localStorage)
const direction = readDirection(() => window.localStorage, language)
document.documentElement.lang = language
document.documentElement.dir = direction

/**
 * The theme, before the first render for the same reason as the direction: so nothing flashes in the wrong
 * one (13b, PHASE4 spec §4). His choice when he has made one, the operating system's when he has not.
 *
 * `ThemeMenu` keeps following the system afterwards and re-applies through this same one writer, so the
 * attribute never has two authors.
 */
applyTheme(resolveTheme(readTheme(() => window.localStorage), prefersLight()))

createRoot(root).render(
  <StrictMode>
    <DirectionProvider dir={direction}>
      {/* The words follow the same one read as `<html lang>` (D-163). */}
      <LanguageContext value={language}>
        <App />
      </LanguageContext>
    </DirectionProvider>
  </StrictMode>,
)

registerServiceWorker()
