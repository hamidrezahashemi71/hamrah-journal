import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../../shared/source-files.ts'

/**
 * **An icon is drawn in the pack, and reached through its one door** (ICON-1, D-1049; C11 applied to icons).
 *
 * 1. No `<svg>` — as JSX or as `createElement('svg', …)` — in a client source file outside `client/design/icons/`, but
 *    the named drawings that are not icons. Read by the TypeScript AST, so a comment or a string that says `<svg`
 *    (a test's regex, a doc line) is not one.
 * 2. No import of `design/icons/<anything but index.ts>` from outside the pack.
 */
const PACK = 'client/design/icons/'

const NOT_ICONS: Readonly<Record<string, string>> = {
  // The logo: two bars painted by `Mark.module.css` (`--mark-stroke`, `--mark-fill`); `theme.spec` reads its first rect.
  'client/design/Mark.tsx': 'the logo',
  // «آمار»'s charts, drawn from the figures, and their legend swatches drawn with the chart's own classes.
  'client/features/stats/charts/DailyChart.tsx': 'a chart',
  'client/features/stats/charts/EquityChart.tsx': 'a chart',
  'client/features/stats/charts/RollingChart.tsx': 'a chart',
  // The day's clock: its face drawn from the time, every colour a class of `DayClock.module.css` (CLOCK-1, D-1168).
  'client/features/day-clock/AnalogueFace.tsx': 'the clock',
}

/** Where a file draws an `<svg>` of its own: `line:column` of each. */
export function svgSitesOf(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const sites: string[] = []
  const at = (node: ts.Node): string => {
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
    return `${String(line + 1)}:${String(character + 1)}`
  }
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(source) === 'svg') sites.push(at(node))
    if (ts.isCallExpression(node) && /(^|\.)createElement(NS)?$/.test(node.expression.getText(source))) {
      const tag = node.arguments.find((argument) => ts.isStringLiteral(argument))
      if (tag !== undefined && ts.isStringLiteral(tag) && tag.text === 'svg') sites.push(at(node))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return sites
}

/** The import specifiers of a file that reach past the pack's `index.ts`. */
export function deepPackImportsOf(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const specifiers: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text)
    }
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'import' && node.arguments[0] !== undefined && ts.isStringLiteral(node.arguments[0])) {
      specifiers.push(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return specifiers.filter((specifier) => /(^|\/)icons\/(?!index\.ts$)/.test(specifier) && /design\/icons\/|^\.\/icons\//.test(specifier))
}

describe('icons only in the pack, through its one door (D-1049)', () => {
  const sources = sourceFilesUnder('client').filter((file) => !/\.test\.tsx?$/.test(file))
  const outside = sources.filter((file) => !file.startsWith(PACK))

  it('scans the client', () => {
    expect(sources.length).toBeGreaterThan(300)
  })

  it('draws no <svg> outside the pack but the named drawings that are not icons', () => {
    const found = outside
      .filter((file) => NOT_ICONS[file] === undefined)
      .flatMap((file) => svgSitesOf(file, readFileSync(join(ROOT, file), 'utf8')).map((site) => `${file}:${site}`))
    expect(found).toEqual([])
  }, 60_000)

  it('imports the pack only through its index.ts', () => {
    const found = outside.flatMap((file) => deepPackImportsOf(file, readFileSync(join(ROOT, file), 'utf8')).map((specifier) => `${file}: ${specifier}`))
    expect(found).toEqual([])
  }, 60_000)

  it('keeps every named exception, and each still draws its <svg>', () => {
    for (const file of Object.keys(NOT_ICONS)) expect(svgSitesOf(file, readFileSync(join(ROOT, file), 'utf8')).length, file).toBeGreaterThan(0)
  })

  it.each([
    ['a JSX <svg>', 'x.tsx', 'export const A = () => <svg viewBox="0 0 1 1" />', 1],
    ['an open-and-close <svg>', 'x.tsx', 'export const A = () => <svg><path d="M0 0" /></svg>', 1],
    ['createElement', 'x.ts', "createElement('svg', null)", 1],
    ['React.createElement', 'x.ts', "React.createElement('svg', {})", 1],
    ['the pack\'s Icon', 'x.tsx', 'export const A = () => <Icon name="bell" size="glyph" />', 0],
    ['a comment that names it', 'x.tsx', '// draws an <svg> here\nexport const A = 1', 0],
    ['a string that holds it', 'x.ts', "const pattern = /<svg[^>]*>/; const s = '<svg>'", 0],
    ['another element', 'x.ts', "createElement('span', null)", 0],
  ] as const)('%s', (_name, file, text, count) => {
    expect(svgSitesOf(file, text)).toHaveLength(count)
  })

  it.each([
    ['a drawing reached directly', "import { drawing } from '../../design/icons/drawings/bell.tsx'", 1],
    ['the registry reached directly', "import { ICONS } from '../design/icons/registry.ts'", 1],
    ['the shelf reaching past the index', "import { Icon } from './icons/Icon.tsx'", 1],
    ['a lazy import past the index', "const A = lazy(() => import('../design/icons/drawings/bell.tsx'))", 1],
    ['the index', "import { Icon } from '../../design/icons/index.ts'", 0],
    ['the shelf through the index', "import { Icon } from './icons/index.ts'", 0],
    ['an unrelated icons folder', "import { x } from './position-feed/icons.tsx'", 0],
  ] as const)('%s', (_name, text, count) => {
    expect(deepPackImportsOf('x.ts', text)).toHaveLength(count)
  })
})
