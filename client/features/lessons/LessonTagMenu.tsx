import type { LessonTagsView } from '../../../shared/schemas/lesson-tag.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { TAG_WORDS, TagPicker, useTagTicks } from '../tags/index.ts'
import { setLessonTags } from './api.ts'
import { sectionsFor, tagIdsOf } from './lessonTags.ts'
import { LESSONS_WORDS } from './locale/index.ts'

/**
 * **A lesson row's «…»: his tags, ticked on and off** (TAG-2, D-1084) — the card's own menu (`TagPicker`) and its own
 * tick handling (`useTagTicks`): each tick sends the lesson's whole set at once, which is not a lesson edit; the page
 * re-reads after it (`announced`). Any account's tags, under each account's name when more than one offers any.
 */
export function LessonTagMenu({ lessonId, view }: { lessonId: string; view: LessonTagsView | null }) {
  const words = useWords(LESSONS_WORDS)
  const tagWords = useWords(TAG_WORDS)
  const ticks = useTagTicks(tagIdsOf(view, lessonId), (next) => setLessonTags(lessonId, next), `lesson-tags-${lessonId}`)
  return <TagPicker label={words.row.tags} sections={sectionsFor(view, ticks.carried, tagWords.menuTags)} carried={ticks.carried} onChange={ticks.change} />
}
