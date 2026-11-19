import type { AfterResultFact } from '../../../shared/schemas/after-result.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { useAfterResultHost } from './facts.ts'
import { AFTER_RESULT_WORDS } from './locale/index.ts'
import { AnswersLine, StripRow } from './QuestionViews.tsx'

/**
 * **Under a closing result: his answers at it** (HOUG-1, his Q2 (d)) — in place of the day-mood's own row there, since
 * the dialog asks the mood too. «پاسخ دادن» while today's dialog still asks this result, set aside or not.
 */
export function AfterResultLine({ fact }: { fact: AfterResultFact }) {
  const words = useWords(AFTER_RESULT_WORDS)
  const moodWords = useWords(DAY_MOOD_WORDS)
  const host = useAfterResultHost()
  const asks = host.pending.some((one) => one.result_card_id === fact.result_card_id)
  return <AnswersLine words={words} moodWords={moodWords} fact={fact} {...(asks ? { onAnswer: () => { host.openOver([fact.result_card_id]) } } : {})} />
}

/**
 * **Under «روز تمام شد»: what was left unanswered today** (HOUG-1, his Q2 (c)) — a strip row of its own beside today's
 * untagged trades (D-993), drawn only once he has ended the day and only while a result still asks; one press opens the
 * dialog over all of them, those he set aside included.
 */
export function UnansweredResults() {
  const words = useWords(AFTER_RESULT_WORDS)
  const host = useAfterResultHost()
  if (host.pending.length === 0) return null
  return <StripRow words={words} count={host.pending.length} onAnswer={() => { host.openOver(host.pending.map((fact) => fact.result_card_id)) }} />
}
