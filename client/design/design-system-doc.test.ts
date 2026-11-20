import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'

/**
 * **`UI_DESIGN_SYSTEM.md` and the shelf say the same thing** (DS-1, D-817). §3 lists exactly what `client/design/index.ts`
 * exports from a component file — an undocumented shared component is red, and so is a documented one that is gone.
 * §4's patterns name sources that exist; §5's specified components name files that do **not** exist yet, so the day
 * one is built the doc has to move it to §3 (or §4) in the same diff — as UX-6B did with the Toast and the Settings
 * category page.
 *
 * Read from the doc's own fixed lines — `Source: \`path\` · Exports: \`A\`, \`B\`` and `Planned: \`path\`` — so prose
 * mentioning a name is never mistaken for an entry.
 */

/** The text of one `## N.` section, up to the next `## `. */
export function section(doc: string, number: number): string {
  const start = doc.search(new RegExp(`^## ${String(number)}\\. `, 'm'))
  if (start === -1) return ''
  const next = doc.slice(start + 1).search(/^## /m)
  return next === -1 ? doc.slice(start) : doc.slice(start, start + 1 + next)
}

const ticked = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '')

/** `Source:` lines: each one's paths, and the names it says the shelf exports from them. */
export function sourcesIn(text: string): { paths: string[]; exports: string[] }[] {
  return [...text.matchAll(/^Source: (.+)$/gm)].map((match) => {
    const [where = '', names = ''] = (match[1] ?? '').split(' · Exports: ')
    return { paths: ticked(where), exports: ticked(names.split(' — ')[0] ?? '') }
  })
}

/** The shelf's value exports from `.tsx` files, by the file they come from — types and helper modules left out. */
export function shelfExports(index: string, base = 'client/design/'): Map<string, string> {
  const shelf = new Map<string, string>()
  for (const match of index.matchAll(/^export \{([^}]+)\} from '\.\/([\w/]+\.tsx)'/gm)) {
    for (const name of (match[1] ?? '').split(',').map((part) => part.trim())) {
      if (name !== '' && !name.startsWith('type ')) shelf.set(name, `${base}${match[2] ?? ''}`)
    }
  }
  return shelf
}

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const DOC = read('UI_DESIGN_SYSTEM.md')
/** The shelf, and the icon pack beside it — its own one door (ICON-1, D-1049), documented in §3 like the shelf. */
const SHELF = new Map([...shelfExports(read('client/design/index.ts')), ...shelfExports(read('client/design/icons/index.ts'), 'client/design/icons/')])

describe('the matchers', () => {
  it('read an entry and leave prose alone', () => {
    const text = 'Source: `client/design/A.tsx` · Exports: `A`, `B` — a line about `C`.\nThe `D` component is mentioned here.'
    expect(sourcesIn(text)).toEqual([{ paths: ['client/design/A.tsx'], exports: ['A', 'B'] }])
  })

  it('take value exports only', () => {
    const index = "export { Button, type ButtonSize } from './Button.tsx'\nexport { PERCENT_STEP } from './stepper/stepText.ts'"
    expect([...shelfExports(index)]).toEqual([['Button', 'client/design/Button.tsx']])
  })
})

describe('UI_DESIGN_SYSTEM.md §3 is the shelf', () => {
  const entries = sourcesIn(section(DOC, 3))
  const documented = new Map(entries.flatMap((entry) => entry.exports.map((name) => [name, entry.paths[0] ?? ''] as const)))

  it('reads a real list, so an empty parse cannot pass', () => {
    expect(entries.length).toBeGreaterThan(10)
    expect(SHELF.size).toBeGreaterThan(20)
  })

  it('documents every component the shelf exports, from the file it comes from', () => {
    expect([...SHELF].filter(([name, path]) => documented.get(name) !== path).map(([name, path]) => `${name} (${path})`)).toEqual([])
  })

  it('documents nothing the shelf does not export', () => {
    expect([...documented.keys()].filter((name) => !SHELF.has(name))).toEqual([])
  })
})

describe('§4 patterns and §5 specified components', () => {
  it('every pattern names sources that exist', () => {
    const paths = sourcesIn(section(DOC, 4)).flatMap((entry) => entry.paths)
    expect(paths.length).toBeGreaterThanOrEqual(2)
    expect(paths.filter((path) => !existsSync(join(ROOT, path)))).toEqual([])
  })

  it('every specified component is still unbuilt — once built, it belongs in §3 or §4', () => {
    const planned = [...section(DOC, 5).matchAll(/^Planned: `([^`]+)`/gm)].map((match) => match[1] ?? '')
    expect(planned.filter((path) => existsSync(join(ROOT, path)))).toEqual([])
  })

  /** DS-1 specified these two; UX-6B built them (D-818, D-819), and their status moved with them. */
  it('the Toast is on the shelf and the Settings category page is a pattern — built, no longer specified', () => {
    expect(sourcesIn(section(DOC, 3)).find((entry) => entry.paths.includes('client/design/Toast.tsx'))?.exports).toEqual(['ToastProvider', 'useToast'])
    expect(sourcesIn(section(DOC, 4)).flatMap((entry) => entry.paths)).toContain('client/features/settings/SettingsCategories.tsx')
    expect(section(DOC, 5)).not.toMatch(/Toast\.tsx|SettingsCategories\.tsx/)
  })
})

/** UX-7 item 6 (D-849): «Speed and precision» — each of the owner's twelve ids defined once, so a brief can cite it. */
describe('§9 Speed and precision', () => {
  it('defines S1–S6 and P1–P6, each exactly once', () => {
    const ids = [...section(DOC, 9).matchAll(/^\*\*([SP][1-6]) · /gm)].map((match) => match[1])
    expect(ids).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'])
  })
})
