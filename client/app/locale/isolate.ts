import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'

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

/** A whole sentence of either language quoted inside another (a stored refusal), kept in its own direction. */
export function quoted(text: string): ReactElement {
  return createElement('bdi', { dir: 'auto' }, text)
}

/**
 * Words and isolated figures as one sentence. A fragment with the parts as separate children rather than an
 * array, which React would ask to key — and a sentence's parts have no identity to key them by.
 */
export function sentence(...parts: ReactNode[]): ReactElement {
  return createElement(Fragment, null, ...parts)
}

/** U+2066 LEFT-TO-RIGHT ISOLATE and U+2069 POP DIRECTIONAL ISOLATE: the isolate `<bdi dir="ltr">` draws, as two characters. */
const LRI = String.fromCodePoint(0x2066)
const PDI = String.fromCodePoint(0x2069)

/**
 * **A figure isolated left to right inside an ATTRIBUTE** (GUARD-BOX-1, D-1139) — a native `title`, an `aria-label`: text
 * that takes no element, so a `<bdi>` cannot reach it, and a signed figure in a Farsi label would lose its sign to the
 * paragraph exactly as an unwrapped one does on screen. The two marks around it are the telegram path's `LRI` / `PDI`
 * (`server/live/telegram-text.ts`). **Attributes only, never rendered text** (D-155): a mark in the text would land in
 * `textContent`, which `e2e/screen-vs-row.ts` parses figures out of — on screen a figure goes through `ltr()`.
 */
export function ltrPlain(text: string): string {
  return `${LRI}${text}${PDI}`
}

/**
 * **A sentence as an ATTRIBUTE's text, each isolated figure still isolated** (GUARD-BOX-1, D-1141): what `ltr()` drew as a
 * `<bdi dir="ltr">` becomes `ltrPlain()`'s two marks — so a Farsi tooltip keeps its figures' signs where the screen has
 * them. For an attribute only (D-155): the drawn text keeps its `<bdi>`.
 */
export function attributeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return String(node)
  if (Array.isArray(node)) return node.map((child: ReactNode) => attributeText(child)).join('')
  if (!isValidElement<{ children?: ReactNode; dir?: string }>(node)) return ''
  const inner = attributeText(node.props.children)
  return node.type === 'bdi' && node.props.dir === 'ltr' ? ltrPlain(inner) : inner
}
