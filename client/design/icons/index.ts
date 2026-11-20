/**
 * **The icon pack — the only way into it** (ICON-1, D-1049; C11 applied to icons). Everything outside this folder
 * imports from here and nowhere deeper: `no-inline-svg.test.ts` fails an import of `design/icons/<anything else>`, and
 * an `<svg>` drawn anywhere but here (the logo and the «آمار» charts are the named exceptions).
 */
export { Icon } from './Icon.tsx'
export { ICON_NAMES, type IconName } from './registry.ts'
export { ICON_SIZES, type IconSize } from './sizes.ts'
export { EMOJI, type EmojiName } from './emoji.ts'
