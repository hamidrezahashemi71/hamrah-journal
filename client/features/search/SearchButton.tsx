import { useWords } from '../../app/locale/useWords.ts'
import { useRoute } from '../../app/useRoute.ts'
import { Icon } from '../../design/icons/index.ts'
import { Button, Tooltip } from '../../design/index.ts'
import { SEARCH_CHORD_KEYS } from '../cards/index.ts'
import { SEARCH_WORDS } from './locale/index.ts'
import { openSearch } from './useSearchChord.ts'

/**
 * **The magnifier, first in the top bar** (SEARCH-1 D8, D-1177) — on every page, as the theme's trigger is drawn: a ghost
 * `sm` button with the 16-px `bar` icon inside the one tooltip («جست‌وجو», then the chord's key caps). On the search page itself it
 * is the page on screen (`aria-current`), and a press puts the focus back in the field.
 */
export function SearchButton() {
  const words = useWords(SEARCH_WORDS)
  const here = useRoute().name === 'search'
  return (
    <Tooltip text={<>{words.open}<br /><kbd dir="ltr">{SEARCH_CHORD_KEYS}</kbd></>}>
      <Button size="sm" variant="ghost" aria-label={words.open} aria-current={here ? 'page' : undefined} data-search-open onClick={openSearch}>
        <Icon name="search" size="bar" />
      </Button>
    </Tooltip>
  )
}
