import { createContext, use, useMemo, useState, type ReactNode } from 'react'

import type { Lesson } from '../../../shared/schemas/lesson.ts'
import { LessonForm } from './LessonForm.tsx'

/**
 * **One lesson form for the whole app** (MENTOR-1A, D-918) — the page's «درس جدید» and its edit, a card's «تبدیل به درس»
 * and a review answer's all open this one, held above every page in `App.tsx`. A card's «…» is a menu that unmounts as
 * it closes, so the form cannot live inside it; one host means one form to keep right.
 */
export type LessonFormRequest =
  | { readonly mode: 'new' }
  | { readonly mode: 'edit'; readonly lesson: Lesson }
  | { readonly mode: 'promote'; readonly text: string; readonly from: { readonly card: string } | { readonly day: string } }

interface LessonForms {
  readonly open: (request: LessonFormRequest) => void
}

const LessonFormContext = createContext<LessonForms | null>(null)

/** The way to open the form — null outside the host (a test rendering one part alone). */
export const useLessonForm = (): LessonForms | null => use(LessonFormContext)

export function LessonFormHost({ children }: { children: ReactNode }) {
  // Each opening is a fresh form (its own boxes and baseline), even for the same lesson twice.
  const [opened, setOpened] = useState<{ readonly n: number; readonly request: LessonFormRequest } | null>(null)
  const forms = useMemo<LessonForms>(() => ({ open: (request) => { setOpened((was) => ({ n: (was?.n ?? 0) + 1, request })) } }), [])
  return (
    <LessonFormContext value={forms}>
      {children}
      {opened !== null && <LessonForm key={opened.n} request={opened.request} onClose={() => { setOpened(null) }} />}
    </LessonFormContext>
  )
}
