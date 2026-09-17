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

/**
 * A word prop's expression is read the way a child is — the literal itself, or a `?:` / `&&` branch — and not
 * as "any literal anywhere inside". The first cut used a descendant match, which reached into an element
 * placed in the prop and flagged its own `dir="auto"` as user text (12b-2, D-163).
 */
const WORD_PROP = `JSXAttribute[name.name=${WORD_PROPS}]`

export const literalTextSelectors: readonly { selector: string; message: string }[] = [
  `JSXText[value=/${LETTERS}/]`,
  `${WORD_PROP} > Literal[value=/${LETTERS}/]`,
  ...[WORD_PROP, 'JSXElement', 'JSXFragment'].flatMap((parent) => [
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
 * D-141's discipline. **Adding an entry is the one move this exists to make visible in a diff.**
 *
 * 35 after 12b, 15 after 12b-2, **1 after 12b-3**: `App.tsx`, the not-found screen, cut from 12b-3 by `scope-warden`
 * together with the browser tab title — the "12b-3 remainder". **Empty since day 16**, the next session to touch
 * `App.tsx` (`PHASE5_BEFORE_MT5_SPEC.md` §11). Kept as a named empty list, so the one move it exists to make visible
 * — adding an entry — still shows in a diff.
 */
export const LITERAL_ALLOWLIST: readonly string[] = []
