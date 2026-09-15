/**
 * **No literal user text in a component** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §8, D-154.
 *
 * All user-visible text lives in a feature's `locale/en.ts` and `locale/fa.ts`, read by property — never by a
 * string key, which this rule would flag and TypeScript could not check. Without the rule the translation
 * rots within three features: an English-only string added in a hurry looks exactly like finished work.
 *
 * Here rather than inline in `eslint.config.js` so `literal-rule.test.ts` holds the **same** selectors and
 * list the linter runs, not a copy of them — the way `playwright.config.ts` reads its key from `language.ts`.
 *
 * "Text" is two or more Latin or Arabic-script letters in a row, so punctuation and figures — `—`, `…`, `·`,
 * `%` — are not text. Flagged: JSX text; a literal or template in the props that carry words to a person; and
 * a literal or template that is a JSX child directly, or a branch of a `?:` or `&&` there.
 *
 * **It will not be perfect, and spec §8 says it does not have to be.** It cannot see: a nested ternary's inner
 * branches; a sentence in a `.ts` map or helper that reaches the screen through a variable (`REFUSAL_TEXT`,
 * `describe()`); a prop not in the list below. Its job is to make an English-only string annoying to add.
 */

const LETTERS = '[A-Za-z\\u0600-\\u06FF]{2,}'
const WORD_PROPS = '/^(aria-label|aria-description|placeholder|title|alt|label|hint|legend|error|message|notice)$/'

export const LITERAL_MESSAGE =
  "User-visible text belongs in the feature's locale/en.ts and locale/fa.ts (PHASE3 spec §8, D-154), read by property."

export const literalTextSelectors: readonly { selector: string; message: string }[] = [
  `JSXText[value=/${LETTERS}/]`,
  `JSXAttribute[name.name=${WORD_PROPS}] > Literal[value=/${LETTERS}/]`,
  `JSXAttribute[name.name=${WORD_PROPS}] > JSXExpressionContainer Literal[value=/${LETTERS}/]`,
  `JSXAttribute[name.name=${WORD_PROPS}] > JSXExpressionContainer TemplateElement[value.raw=/${LETTERS}/]`,
  ...['JSXElement', 'JSXFragment'].flatMap((parent) => [
    `${parent} > JSXExpressionContainer > Literal[value=/${LETTERS}/]`,
    `${parent} > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/${LETTERS}/]`,
    `${parent} > JSXExpressionContainer > ConditionalExpression > Literal[value=/${LETTERS}/]`,
    `${parent} > JSXExpressionContainer > ConditionalExpression > TemplateLiteral > TemplateElement[value.raw=/${LETTERS}/]`,
    `${parent} > JSXExpressionContainer > LogicalExpression > Literal[value=/${LETTERS}/]`,
    `${parent} > JSXExpressionContainer > LogicalExpression > TemplateLiteral > TemplateElement[value.raw=/${LETTERS}/]`,
  ]),
].map((selector) => ({ selector, message: LITERAL_MESSAGE }))

/**
 * **The ratchet: every file still holding literal text on 12b, before extraction** — 197 hits in 35 files.
 *
 * `scope-warden` ruled that the rule lands live on 12b although the strings move on 12b-2. So every file that
 * held a hit when the rule arrived is listed, and nothing else: a file not listed fails lint on its first
 * literal, and `literal-rule.test.ts` fails a listed file that no longer holds one — so the list only shrinks,
 * D-141's discipline. **Adding an entry is the one move this exists to make visible in a diff.** It is empty
 * when 12b-2 is done.
 */
export const LITERAL_ALLOWLIST: readonly string[] = [
  'client/app/App.tsx',
  'client/features/accounts/AccountForm.tsx',
  'client/features/accounts/AccountsPage.tsx',
  'client/features/accounts/DeleteAccountDialog.tsx',
  'client/features/accounts/ThresholdFields.tsx',
  'client/features/backup/BackupPanel.tsx',
  'client/features/backup/RestoreDialog.tsx',
  'client/features/calculator/ScratchCalculator.tsx',
  'client/features/cards/CardActions.tsx',
  'client/features/cards/CardFields.tsx',
  'client/features/cards/CardFormDialog.tsx',
  'client/features/cards/CardFormFrame.tsx',
  'client/features/cards/CardWhenFields.tsx',
  'client/features/cards/DeleteCardDialog.tsx',
  'client/features/cards/DraftNotice.tsx',
  'client/features/cards/images/CardImages.tsx',
  'client/features/cards/images/ImageDropZone.tsx',
  'client/features/cards/images/ImageStrip.tsx',
  'client/features/cards/images/Lightbox.tsx',
  'client/features/cards/kinds/note/Form.tsx',
  'client/features/cards/kinds/plan/Form.tsx',
  'client/features/cards/kinds/result/Form.tsx',
  'client/features/cards/kinds/trade/Form.tsx',
  'client/features/cards/NewCardBar.tsx',
  'client/features/cards/RecordButton.tsx',
  'client/features/cards/risk/PositionFields.tsx',
  'client/features/cards/risk/PositionNotes.tsx',
  'client/features/cards/risk/PositionSummary.tsx',
  'client/features/cards/risk/RiskFields.tsx',
  'client/features/cards/risk/RiskReadout.tsx',
  'client/features/journal/AccountUnavailable.tsx',
  'client/features/journal/DayTabs.tsx',
  'client/features/journal/MonthHeader.tsx',
  'client/features/journal/MonthPage.tsx',
  'client/features/open-plans/OpenPlans.tsx',
]
