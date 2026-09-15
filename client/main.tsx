import { DirectionProvider } from '@radix-ui/react-direction'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './design/tokens.css'
import { App } from './app/App.tsx'
import { readDirection, readLanguage } from './app/language.ts'
import { LanguageContext } from './app/locale/useWords.ts'

const root = document.getElementById('root')
if (root === null) throw new Error('no #root element')

/**
 * Direction is set once, at the document, before the first render (PHASE3 spec §5) — and the same value
 * goes to Radix, which reads direction from its own provider and would otherwise stay `ltr` in silence.
 * It is the language's, unless the test harness has seeded an override (D-153).
 */
const language = readLanguage(() => window.localStorage)
const direction = readDirection(() => window.localStorage, language)
document.documentElement.lang = language
document.documentElement.dir = direction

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
