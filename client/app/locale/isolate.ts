import { createElement, Fragment, type ReactElement, type ReactNode } from 'react'

/**
 * **A figure inside a sentence, isolated left to right** — PHASE3 spec §4, amending D-155 (D-163).
 *
 * D-155 isolated whole elements that held only figures: a balance, a risk read-out. A Farsi sentence with a
 * figure in it is different — isolating the whole sentence left to right would lay its Farsi words out
 * backwards. So only the figure is isolated, and the sentence runs in the page's direction around it:
 * `با 1.00 لات در محدوده می‌مانید` keeps `1.00` whole and the words in Farsi order.
 *
 * `<bdi>` rather than a bidi control character: it adds no character to `textContent`, which
 * `e2e/screen-vs-row.ts` parses figures out of. Plain `.ts` with `createElement`, because a locale file
 * holds words and no JSX — and the no-literal lint rule reads `.tsx` only.
 */
export function ltr(text: string): ReactElement {
  return createElement('bdi', { dir: 'ltr' }, text)
}

/**
 * Words and isolated figures as one sentence. A fragment with the parts as separate children rather than an
 * array, which React would ask to key — and a sentence's parts have no identity to key them by.
 */
export function sentence(...parts: ReactNode[]): ReactElement {
  return createElement(Fragment, null, ...parts)
}
