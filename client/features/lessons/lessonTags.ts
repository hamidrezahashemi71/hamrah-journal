import type { LessonTagsView } from '../../../shared/schemas/lesson-tag.ts'
import type { Tag } from '../../../shared/schemas/tag.ts'
import type { TagSection } from '../tags/index.ts'

/**
 * **His tags on «درس‌ها», as the page and the form draw them** (TAG-2, D-1084) — pure. The library is the journal's, so
 * a lesson takes **any account's** tag (his plan-mode ruling, 2026-11-23): the menu and the filter offer every account's,
 * under each account's name when more than one offers any, and an account switch changes nothing here.
 */
export const NO_LESSON_TAGS: LessonTagsView = { accounts: [], list: [], by_lesson: {} }

/** A lesson's tag ids — none before the first read. */
export const tagIdsOf = (view: LessonTagsView | null, lessonId: string): readonly string[] => view?.by_lesson[lessonId] ?? []

/** Tags as rows in the journal's order — the form's ticks keep his order, the chips the journal's; an id not read yet is skipped. */
export function tagsOfIds(view: LessonTagsView | null, ids: readonly string[]): Tag[] {
  return (view?.list ?? []).filter((tag) => ids.includes(tag.id))
}

/**
 * **The menu's sections**: one per account with a tag to offer — its active tags while the account is not archived,
 * and every tag the lesson carries, archived or of an archived account, so it can be taken off. One section takes
 * `heading` («برچسب‌ها»), as a card's menu does; several take their accounts' names; none is one empty section, which
 * says where tags are made.
 */
export function sectionsFor(view: LessonTagsView | null, carried: readonly string[], heading: string): TagSection[] {
  const sections = (view?.accounts ?? []).flatMap((account) => {
    const tags = (view?.list ?? []).filter((tag) =>
      tag.account_id === account.id && (carried.includes(tag.id) || (tag.archived_at === null && account.archived_at === null)))
    return tags.length === 0 ? [] : [{ key: account.id, heading: account.name, tags }]
  })
  const [only] = sections
  if (only === undefined) return [{ key: 'tags', heading, tags: [] }]
  return sections.length === 1 ? [{ ...only, heading }] : sections
}

/** **The filter's choices**: the tags some lesson on the page carries, by account — the account named when more than one. */
export function filterTagGroups(view: LessonTagsView | null): { readonly key: string; readonly name: string; readonly tags: readonly Tag[] }[] {
  const carried = new Set(Object.values(view?.by_lesson ?? {}).flat())
  return (view?.accounts ?? []).flatMap((account) => {
    const tags = (view?.list ?? []).filter((tag) => tag.account_id === account.id && carried.has(tag.id))
    return tags.length === 0 ? [] : [{ key: account.id, name: account.name, tags }]
  })
}
