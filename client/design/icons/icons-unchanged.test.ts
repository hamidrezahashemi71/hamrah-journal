import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { DirectionProvider } from '@radix-ui/react-direction'
import * as React from 'react'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { MOODS } from '../../../shared/schemas/day-mood.ts'
import type { FeedEvent } from '../../../shared/position-feed/feed.ts'
import { ROOT } from '../../../shared/source-files.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ThemeIcon } from '../../app/ThemeIcon.tsx'
import { MoodIcon } from '../../features/day-mood/moods.tsx'
import { FeedIcon } from '../../features/position-feed/icons.tsx'
import { CategoryIcon } from '../../features/settings/CategoryIcon.tsx'
import { CATEGORY_IDS } from '../../features/settings/categories.ts'
import { Button } from '../Button.tsx'
import { InfoHint } from '../InfoHint.tsx'
import { Icon, type IconName } from './index.ts'

/**
 * **ICON-1 moved every icon and changed no drawing** (D-1050) — the proof without a browser. `before-icon-1.frozen.json`
 * holds what the code at `d5cd4616` rendered, captured before the move: each exported icon component per variant, and
 * each inline `<svg>` lifted from its file by the TypeScript AST and evaluated per branch. Here the same things are
 * rendered as the code stands now — the components themselves, and each site's own `<Icon …/>` lifted from its file the
 * same way — and compared element by element: the tag, the SET of attributes (React writes them in prop order, and six
 * orders existed), the children in order. CSS-module classes are compared by their local names.
 *
 * Temporary scaffolding, not a pattern (D-034 stands): retired by the first session after the gate's OPT-0 run shows
 * that no shot moved — the shots are the standing proof. New icons are not added here (`registry.test.ts` holds them).
 */
interface Before { readonly about: string; readonly entries: Readonly<Record<string, string>> }
const BEFORE = JSON.parse(readFileSync(join(ROOT, 'client/design/icons/before-icon-1.frozen.json'), 'utf8')) as Before

const svgOf = (markup: string): string => {
  const found = markup.match(/<svg[\s\S]*?<\/svg>/g) ?? []
  if (found.length !== 1) throw new Error(`expected one <svg>, found ${String(found.length)} in ${markup}`)
  return found[0] ?? ''
}
const render = (element: ReactElement): string => svgOf(renderToStaticMarkup(element))

const HASHED_CLASS = /^_(.+)_[0-9a-f]{6}$/
const ATTRIBUTE = /([\w:-]+)="([^"]*)"/g

/** Each start tag's attributes as a sorted set; a CSS module's class by its local name. Children keep their order. */
export function canon(markup: string): string {
  return markup.replace(/<([a-zA-Z][\w-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g, (_all, tag: string, attributes: string, close: string) => {
    const set = [...attributes.matchAll(ATTRIBUTE)].map(([, key = '', value = '']) =>
      key === 'class' ? `class="${value.split(/\s+/).map((name) => name.replace(HASHED_CLASS, '$1')).join(' ')}"` : `${key}="${value}"`)
    return `<${tag}${set.sort().map((attribute) => ` ${attribute}`).join('')}${close}>`
  })
}

/** A CSS module seen by its local names. */
const styles = new Proxy({}, { get: (_target, key) => String(key) })

/** The one `<Icon …/>` of a site's file, lifted by the TypeScript AST and evaluated with the given names in scope. */
function lift(file: string, scope: Readonly<Record<string, unknown>>): string {
  const text = readFileSync(join(ROOT, file), 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'Icon') found.push(node.getText(source))
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (found.length !== 1) throw new Error(`${file}: expected one <Icon>, found ${String(found.length)}`)
  const js = ts.transpileModule(`(${found[0] as string})`, {
    compilerOptions: { jsx: ts.JsxEmit.React, jsxFactory: 'React.createElement', jsxFragmentFactory: 'React.Fragment', target: ts.ScriptTarget.ES2022 },
  }).outputText.trim().replace(/;$/, '')
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates the repo's own one-line JSX, lifted above
  const make = new Function('React', 'Icon', ...Object.keys(scope), `return ${js}`) as (...values: unknown[]) => ReactElement
  return render(make(React, Icon, ...Object.values(scope)))
}

const GLYPHS: readonly IconName[] = [
  'edit', 'delete', 'show', 'hide', 'copy', 'detach', 'like', 'dislike',
  'filter', 'foldAll', 'unfoldAll', 'sync', 'newestFirst', 'oldestFirst', 'back', 'chart', 'rocket',
]
const FEED: Readonly<Record<string, FeedEvent>> = {
  fill: { type: 'fill' } as FeedEvent,
  partial: { type: 'exit' } as FeedEvent,
  close: { type: 'close' } as FeedEvent,
  SL: { type: 'level', level: 'SL' } as FeedEvent,
  TP: { type: 'level', level: 'TP' } as FeedEvent,
}
const SITES: readonly (readonly [string, string, Readonly<Record<string, unknown>>])[] = [
  ['ReloadButton', 'client/app/ReloadButton.tsx', {}],
  ['ChatLauncher', 'client/features/ai-chat/ChatLauncher.tsx', {}],
  ['PriceAlertButton', 'client/features/price-alerts/PriceAlertButton.tsx', {}],
  ['MistakesBox.rail', 'client/features/mistakes-box/MistakesBox.tsx', { styles }],
  ['PositionFeed.rail', 'client/features/position-feed/PositionFeed.tsx', {}],
  ['SessionsBox.rail', 'client/features/sessions/SessionsBox.tsx', {}],
  ['SideBox.fold', 'client/features/side-column/SideBox.tsx', {}],
  ['SignalsBox.rail', 'client/features/signals/SignalsBox.tsx', {}],
  ['LikedTips.rail', 'client/features/tips/LikedTips.tsx', {}],
  ['WaitBox.rail', 'client/features/wait/WaitBox.tsx', {}],
  ['CopyCardButton:idle', 'client/features/cards/copy/CopyCardButton.tsx', { styles, done: false }],
  ['CopyCardButton:done', 'client/features/cards/copy/CopyCardButton.tsx', { styles, done: true }],
  ['PasteCardButton', 'client/features/cards/copy/PasteCardButton.tsx', { styles }],
  ['DeleteDayCards', 'client/features/cards/deletion/DeleteDayCards.tsx', { styles }],
  ['CopyFigure:idle', 'client/features/cards/risk/CopyFigure.tsx', { state: 'idle' }],
  ['CopyFigure:copied', 'client/features/cards/risk/CopyFigure.tsx', { state: 'copied' }],
  ['CopyFigure:failed', 'client/features/cards/risk/CopyFigure.tsx', { state: 'failed' }],
  ['MonthHeader.eye:open', 'client/features/journal/MonthHeader.tsx', { open: true }],
  ['MonthHeader.eye:closed', 'client/features/journal/MonthHeader.tsx', { open: false }],
  // `BellIcon` went; its two callers draw the pack's bell.
  ['BellIcon', 'client/features/reminders/ReminderButton.tsx', {}],
  ['BellIcon', 'client/features/reminders/ReminderBell.tsx', {}],
]

/** Every icon as the code renders it now, keyed as the capture keyed it. */
function after(): readonly (readonly [string, string])[] {
  const rows: (readonly [string, string])[] = []
  for (const name of GLYPHS) rows.push([`Glyph:${name}`, render(createElement(Button, { icon: name, children: 'x' }))])
  rows.push(['Glyph:back@rtl', render(createElement(DirectionProvider, { dir: 'rtl' }, createElement(Button, { icon: 'back', children: 'x' })))])
  for (const theme of ['dark', 'light', 'sunrise'] as const) rows.push([`ThemeIcon:${theme}`, render(createElement(ThemeIcon, { theme }))])
  for (const category of CATEGORY_IDS) rows.push([`CategoryIcon:${category}`, render(createElement(CategoryIcon, { category }))])
  for (const [key, event] of Object.entries(FEED)) rows.push([`FeedIcon:${key}`, render(createElement(FeedIcon, { event }))])
  for (const mood of MOODS) rows.push([`MoodIcon:${mood}`, render(createElement(MoodIcon, { mood }))])
  rows.push(['InfoHint', render(createElement(LanguageContext, { value: 'en' }, createElement(InfoHint, { text: 'x' })))])
  for (const [key, file, scope] of SITES) rows.push([key, lift(file, scope)])
  return rows
}

describe('ICON-1 changed no drawing (D-1050)', () => {
  const rows = after()

  it('renders every icon the capture held, and nothing it did not', () => {
    expect([...new Set(rows.map(([key]) => key))].sort()).toEqual(Object.keys(BEFORE.entries).sort())
  })

  it.each(rows.map(([key, markup], index) => [`${key} #${String(index)}`, key, markup] as const))('%s is the drawing it was', (_label, key, markup) => {
    expect(canon(markup)).toBe(canon(BEFORE.entries[key] ?? ''))
  })

  it('compares attribute sets, not attribute order — and still sees one changed digit', () => {
    expect(canon('<svg b="2" a="1"><path d="M1 2"></path></svg>')).toBe(canon('<svg a="1" b="2"><path d="M1 2"></path></svg>'))
    expect(canon('<svg class="_icon_ab12cd"></svg>')).toBe('<svg class="icon"></svg>')
    expect(canon('<svg a="1"><path d="M1 2"></path></svg>')).not.toBe(canon('<svg a="1"><path d="M1 3"></path></svg>'))
    expect(canon('<svg a="1"><path d="M1 2"></path><circle r="1"></circle></svg>')).not.toBe(canon('<svg a="1"><circle r="1"></circle><path d="M1 2"></path></svg>'))
  })
}, 60_000)
