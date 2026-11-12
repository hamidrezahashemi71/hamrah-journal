// @ts-check
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

import { LITERAL_ALLOWLIST, literalTextSelectors } from './client/app/locale/literal-rule.ts'

/**
 * ARCHITECTURE.md §3 — the binding rule.
 *
 * `switch (kind)` / `kind === '…'` may appear ONLY inside `shared/card-kinds/` and
 * `client/features/cards/kinds/index.ts`. Everywhere else it is a defect: it is what
 * spreads knowledge of the kinds across the form, the list, the validator and the API,
 * so that adding a fifth kind means finding eight places and silently missing one.
 *
 * It is enforced mechanically because it is the exact thing that decays first under
 * time pressure.
 */
const KIND_BRANCH_MESSAGE =
  'Branching on a card kind outside the registry is a defect (ARCHITECTURE.md §3). ' +
  'Declare the behaviour on the kind definition in shared/card-kinds/ and read it from the registry.'

/** Both operand positions, so a Yoda condition is not a way around the rule. */
const kindBranchSelectors = [
  'SwitchStatement[discriminant.name="kind"]',
  'SwitchStatement[discriminant.property.name="kind"]',
  'BinaryExpression[operator=/^[=!]==?$/][left.name="kind"]',
  'BinaryExpression[operator=/^[=!]==?$/][left.property.name="kind"]',
  'BinaryExpression[operator=/^[=!]==?$/][right.name="kind"]',
  'BinaryExpression[operator=/^[=!]==?$/][right.property.name="kind"]',
].map((selector) => ({ selector, message: KIND_BRANCH_MESSAGE }))

/**
 * SPEC.md §3 — the journal day is a LOCAL calendar date. This expression returns the UTC
 * date. At UTC+3:30 that is the same day or the one BEFORE, never after, so an entry written
 * between midnight and 03:30 local lands on yesterday's tab. Allowed nowhere; use localDay()
 * from shared/time.ts.
 */
const utcDateSliceSelector = {
  selector:
    'CallExpression[callee.property.name="slice"][callee.object.callee.property.name="toISOString"]',
  message:
    'toISOString().slice(0, 10) is the UTC date, not the local journal day (SPEC.md §3). Use localDay().',
}

export default tseslint.config(
  {
    // `opt/out/`: the OPT track's own builds and baselines (OPT-0) — generated, never source.
    ignores: ['node_modules/', 'dist/', 'coverage/', 'test-results/', 'data/', '.claude/', 'opt/out/'],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        // Both configs, because the client and the server are separate TypeScript programs:
        // only the server's forbids the DOM lib.
        project: ['./tsconfig.json', './tsconfig.client.json', './tsconfig.e2e.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-restricted-syntax': ['error', ...kindBranchSelectors, utcDateSliceSelector],
    },
  },

  /**
   * PHASE3 spec §8 — no literal user text in a component (D-154). The selectors, and the ratchet of files
   * still holding text before 12b-2's extraction, are in `client/app/locale/literal-rule.ts`, where their
   * test reads the same values. A later `no-restricted-syntax` replaces an earlier one's options rather than
   * adding to them, so the card-kind and local-day selectors are repeated here.
   */
  {
    files: ['client/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/locale/**', ...LITERAL_ALLOWLIST],
    rules: {
      'no-restricted-syntax': ['error', ...kindBranchSelectors, utcDateSliceSelector, ...literalTextSelectors],
    },
  },

  // The two locations ARCHITECTURE.md §3 sanctions. The local-day rule still applies here.
  {
    files: ['shared/card-kinds/**/*.ts', 'client/features/cards/kinds/index.ts'],
    rules: {
      'no-restricted-syntax': ['error', utcDateSliceSelector],
    },
  },

  // Config files are plain JS and are not part of the type-checked program.
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  // The service worker runs in its own global scope, not Node's or the page's (13c).
  {
    files: ['client/public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
)
