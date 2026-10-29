import type { Language } from '../../app/language.ts'
import { CATEGORY_IDS, type CategoryId } from './categories.ts'
import { BLOCK_IDS, BLOCKS, type BlockEntry, type BlockId } from './registry.ts'

/**
 * **The search box over the nav** (UX-6B, `UI_DESIGN_SYSTEM.md` §4): which blocks hold a label containing what he
 * typed, and so which categories hold a match. Case and the two spellings of «ی» and «ک», and the zero-width non-joiner,
 * do not decide a match: «تنظیمات» typed with an Arabic yeh still finds it.
 */
export interface SearchResult {
  /** Null when the box is empty: nothing is dimmed, nothing is marked. */
  readonly blocks: ReadonlySet<BlockId> | null
  readonly categories: ReadonlySet<CategoryId> | null
  /** The first category holding a match — where Enter goes. */
  readonly first: CategoryId | null
}

const normal = (text: string): string =>
  text.toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, '').replace(/\s+/g, ' ').trim()

export function searchSettings(
  query: string,
  language: Language,
  shown: (id: BlockId, entry: BlockEntry) => boolean = () => true,
): SearchResult {
  const wanted = normal(query)
  if (wanted === '') return { blocks: null, categories: null, first: null }
  const blocks = new Set(BLOCK_IDS.filter((id) => shown(id, BLOCKS[id]) && BLOCKS[id].labels(language).some((label) => normal(label).includes(wanted))))
  const categories = new Set([...blocks].map((id) => BLOCKS[id].category))
  return { blocks, categories, first: CATEGORY_IDS.find((category) => categories.has(category)) ?? null }
}
