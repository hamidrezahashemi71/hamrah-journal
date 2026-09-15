import { DirectionProvider } from '@radix-ui/react-direction'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './design/tokens.css'
import { App } from './app/App.tsx'
import { directionOf, readLanguage } from './app/language.ts'

const root = document.getElementById('root')
if (root === null) throw new Error('no #root element')

/**
 * Direction is set once, at the document, before the first render (PHASE3 spec §5) — and the same value
 * goes to Radix, which reads direction from its own provider and would otherwise stay `ltr` in silence.
 */
const language = readLanguage(() => window.localStorage)
const direction = directionOf(language)
document.documentElement.lang = language
document.documentElement.dir = direction

createRoot(root).render(
  <StrictMode>
    <DirectionProvider dir={direction}>
      <App />
    </DirectionProvider>
  </StrictMode>,
)
