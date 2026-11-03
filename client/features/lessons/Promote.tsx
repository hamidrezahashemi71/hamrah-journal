import { offersLesson } from '../../../shared/card-kinds/lesson.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, HeaderMenuAction } from '../../design/index.ts'
import { useLessonForm } from './LessonFormHost.tsx'
import { LESSONS_WORDS } from './locale/index.ts'

/**
 * **«تبدیل به درس»** (MENTOR-1A, spec §5 "Promote to lesson"; D-918) — the lesson form opened with his words, «خودم», his
 * journal as the source, and the card or the reviewed day kept as the lesson's own. On a card's «…», after «خواندن», for
 * the kinds the registry offers it on (`offersLesson`: a #note, an #analysis, a #result — never a branch on a kind here).
 */
export function PromoteMenuItem({ card }: { card: Card }) {
  const forms = useLessonForm()
  const words = useWords(LESSONS_WORDS)
  if (forms === null || !offersLesson(card.kind)) return null
  return (
    <HeaderMenuAction onSelect={() => { forms.open({ mode: 'promote', text: card.body, from: { card: card.id } }) }} data-card-lesson="">
      {words.promote}
    </HeaderMenuAction>
  )
}

/** The same, beside a saved answer of the day review — an answer left empty has nothing to promote. */
export function PromoteAnswer({ text, day }: { text: string; day: string }) {
  const forms = useLessonForm()
  const words = useWords(LESSONS_WORDS)
  if (forms === null || text === '') return null
  return (
    <Button variant="ghost" size="sm" data-review-lesson="" onClick={() => { forms.open({ mode: 'promote', text, from: { day } }) }}>
      {words.promote}
    </Button>
  )
}
