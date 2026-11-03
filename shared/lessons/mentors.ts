/**
 * **The mentors the lesson form offers** (MENTOR-1A, D-918) — the spec's seed list, then every mentor a lesson already
 * names, each once. No table of its own: the form's mentor box takes a new name as typed, and the name joins the list
 * the moment a lesson carries it (spec §3's "owner can add", without a third table — scope-warden).
 */
export const MENTOR_SEED = ['Brooks', 'Poursamadi', 'Hougaard', 'Steenbarger', 'Claude', 'خودم'] as const

/** His own lessons' mentor — what a promoted card or review answer starts with. */
export const OWN_MENTOR = 'خودم'

/** The seed list first, in its order, then the others in the order the lessons first name them; each name once. */
export function mentorsOf(lessons: readonly { readonly mentor: string }[]): string[] {
  return [...new Set<string>([...MENTOR_SEED, ...lessons.map((lesson) => lesson.mentor)])]
}
