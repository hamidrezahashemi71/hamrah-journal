// @ts-check
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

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
 * SPEC.md §3 — the journal day is a LOCAL calendar date. At UTC+3:30 this expression
 * returns tomorrow for everything logged after 20:30 local, filing every evening entry
 * under the wrong day tab. Allowed nowhere; use localDay() from server/domain.
 */
const utcDateSliceSelector = {
  selector:
    'CallExpression[callee.property.name="slice"][callee.object.callee.property.name="toISOString"]',
  message:
    'toISOString().slice(0, 10) is the UTC date, not the local journal day (SPEC.md §3). Use localDay().',
}

export default tseslint.config(
  {
    ignores: ['node_modules/', 'dist/', 'coverage/', 'test-results/', 'data/', '.claude/'],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-restricted-syntax': ['error', ...kindBranchSelectors, utcDateSliceSelector],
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
)
