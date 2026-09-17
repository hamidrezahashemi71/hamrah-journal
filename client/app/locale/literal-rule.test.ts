import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { ESLint, type Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'

import { ROOT } from '../../../shared/source-files.ts'
import { LITERAL_ALLOWLIST, literalTextSelectors } from './literal-rule.ts'

/**
 * **The no-literal-text rule, and the ratchet that lets it land before the strings move** (D-154).
 *
 * The rule runs in `pnpm lint`; this holds the two things lint alone cannot. What the selectors flag and what
 * they let through is a table of snippets here, so a broken selector — esquery fails quietly, matching nothing
 * — is red rather than a lint run that is green because it looks at nothing. And the allow-list only shrinks:
 * a listed file that no longer holds a literal fails, naming the entry to remove.
 *
 * Linted with a bare parser and only this rule: no type information is needed to find a string literal.
 */

const RULE_ONLY: Linter.Config[] = [
  {
    files: ['**/*.tsx'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { 'no-restricted-syntax': ['error', ...literalTextSelectors] },
  },
]

const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: true, overrideConfig: RULE_ONLY })

async function hits(code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, 'client/features/example/Example.tsx') })
  if (result?.messages.some((message) => message.fatal === true)) throw new Error(`does not parse: ${code}`)
  return result?.messages.length ?? 0
}

/** Each row names how many literals it holds — a ternary with text on both branches is two, one per branch. */
describe('what the rule flags', () => {
  it.each([
    ['JSX text', '<p>Nothing open</p>', 1],
    ['Farsi JSX text', '<p>هنوز حسابی نیست</p>', 1],
    ['a hint prop', '<Field hint="Two decimals" />', 1],
    ['an aria-label', '<button aria-label="Next month" />', 1],
    ['a template in a label prop', '<button aria-label={`${tag}, shortcut ${digit}`} />', 1],
    ['both branches of a ternary in a prop', '<Field label={saving ? "Saving" : "Save"} />', 2],
    ['a string child', '<p>{"Try again"}</p>', 1],
    ['a template child', '<p>{`Add ${label}`}</p>', 1],
    ['both branches of a ternary child', '<p>{saving ? "Saving…" : "Save changes"}</p>', 2],
    ['an && child', '<p>{empty && "No backup yet."}</p>', 1],
    ['a child of a fragment', '<>{"Open plans"}</>', 1],
  ] as const)('%s', async (_name, jsx, count) => {
    expect(await hits(`const element = ${jsx}`)).toBe(count)
  })
})

describe('what the rule lets through', () => {
  it.each([
    ['a figure or a glyph', '<p>{value ?? "—"} … · % ←</p>'],
    ['a word read from a locale by property', '<p>{words.openPlans.empty}</p>'],
    ['a class name', '<p className="tabular">{count}</p>'],
    ['a comparison inside a child', '<p>{direction === "LONG" ? up : down}</p>'],
    ['a single letter, as a key name', '<kbd>N</kbd>'],
    ['a prop that carries no words', '<input inputMode="decimal" type="text" />'],
    ['user text in a variable', '<p dir="auto" title={plan.body}>{plan.body}</p>'],
    /**
     * 12b-2, D-163: the first cut matched any literal *anywhere* inside a word prop's expression, so an element
     * placed in `title` had its own `dir="auto"` flagged as user text — `MonthPage`'s toolbar, on the day it
     * left the allow-list. A prop is read like a child: the literal itself, or a `?:` / `&&` branch of it.
     */
    ['an element inside a word prop, with its own attributes', '<Toolbar title={<span dir="auto">{name}</span>} />'],
  ])('%s', async (_name, jsx) => {
    expect(await hits(`const element = ${jsx}`)).toBe(0)
  })
})

describe('the ratchet', () => {
  it('lists each file once, in order, so an addition is one visible line', () => {
    expect([...LITERAL_ALLOWLIST]).toEqual([...new Set(LITERAL_ALLOWLIST)].sort((a, b) => a.localeCompare(b)))
  })

  it('names only files that exist', () => {
    expect(LITERAL_ALLOWLIST.filter((path) => !existsSync(join(ROOT, path)))).toEqual([])
  })

  it('names only files that still hold literal text — remove an entry once its file is extracted', async () => {
    // An empty list is the ratchet's end state (day 16). `lintFiles([])` lints the whole repository, so it is not asked.
    if (LITERAL_ALLOWLIST.length === 0) return
    const results = await eslint.lintFiles(LITERAL_ALLOWLIST.map((path) => join(ROOT, path)))
    const clean = results
      .filter((result) => result.messages.length === 0)
      .map((result) => result.filePath.slice(ROOT.length).split('\\').join('/'))
    expect(clean, 'these no longer hold literal text: take them off LITERAL_ALLOWLIST').toEqual([])
  }, 60_000)
})
