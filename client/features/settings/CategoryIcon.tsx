import { Icon, type IconName } from '../../design/icons/index.ts'
import type { CategoryId } from './categories.ts'

/**
 * Each category's drawing in the pack (ICON-1, D-1049) — a ledger, two links, a balloon, a bell, a book, a box, three
 * lines of a list (MOD-1: «افزونه‌ها», a list to read; the pack's own `listLines`, no new drawing), a play mark.
 */
const DRAWING: Readonly<Record<CategoryId, IconName>> = {
  account: 'ledger16',
  connections: 'links16',
  chat: 'balloon16',
  alerts: 'bell16',
  journal: 'book16',
  backup: 'box16',
  modules: 'listLines',
  sim: 'play16',
}

/**
 * **A category's icon** (UX-6B, `UI_DESIGN_SYSTEM.md` §4) — 16 px in `currentColor`, so it follows the nav's text in
 * every theme; `aria-hidden`, because the name beside it is what is read. Symmetric shapes, so nothing needs mirroring
 * in a right-to-left page.
 */
export function CategoryIcon({ category }: { category: CategoryId }) {
  return <Icon name={DRAWING[category]} size="bar" data-category-icon={category} />
}
