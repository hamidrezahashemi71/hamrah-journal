import { useState } from 'react'

import type { LessonSlot } from '../../../shared/lessons/triggers.ts'
import { TIP_REASON_LABELS } from '../../../shared/tips/reasons.ts'
import type { ShownTip, TipResponse } from '../../../shared/tips/wire.ts'
import { routeToHash } from '../../app/routes.ts'
import { useErrorText, useLanguage, useWords } from '../../app/locale/useWords.ts'
import { Arrow, IconButton, useToast } from '../../design/index.ts'
import { LESSONS_WORDS } from '../lessons/locale/index.ts'
import { TIPS_WORDS } from './locale/index.ts'
import styles from './Tips.module.css'
import { useTips } from './TipsProvider.tsx'

/**
 * **A tip of the mentor, in the page** (MENTOR-1B, spec §5) — his lesson in his words, a hairline «mentor · kind» chip, why
 * now, and his two one-press answers (SMB7 item 3). Two explicit variants (rule 12): `full` at the day's top, `compact`
 * — one quiet row — in the slots under a card or a banner. Calm by construction (DS §1): no colour of its own, a 4-px
 * inline-start rule as the only decoration, inline in the page and never over a card (S5). Answered, it folds to one
 * line «✓ ثبت شد» and asks nothing again; a failed answer says so in a toast and the buttons stay (D-823).
 */
export type TipVariant = 'full' | 'compact'

export function TipCard({ tip, variant }: { tip: ShownTip; variant: TipVariant }) {
  const words = useWords(TIPS_WORDS)
  const kinds = useWords(LESSONS_WORDS).sourceKinds
  const language = useLanguage()
  const tips = useTips()
  const say = useToast()
  const errorText = useErrorText()
  const [pending, setPending] = useState(false)

  if (tip.response !== null) {
    return (
      <p className={styles.answered} data-tip={tip.impression_id} data-tip-answered={tip.response}>
        <span aria-hidden="true">✓</span> {words.answered} <bdi className={styles.faint} dir="auto">{tip.text_fa}</bdi>
      </p>
    )
  }

  const answer = (response: TipResponse): void => {
    if (tips === null) return
    setPending(true)
    tips.answer(tip, response)
      .catch((cause: unknown) => { say({ key: `tip-answer-${tip.impression_id}`, tone: 'error', text: errorText(cause, words.answerError) }) })
      .finally(() => { setPending(false) })
  }

  return (
    <aside className={styles.tip} data-tip={tip.impression_id} data-variant={variant} data-tip-reason={tip.reason} aria-label={words.label}>
      <p className={styles.text} dir="auto">{tip.text_fa}</p>
      <div className={styles.meta}>
        <span className={styles.chip}><bdi dir="auto">{tip.mentor}</bdi> · {kinds[tip.source_kind]}</span>
        {variant === 'full' && <span className={styles.why}>{words.why(TIP_REASON_LABELS[tip.reason][language])}</span>}
        <span className={styles.answers}>
          <IconButton icon="like" label={words.useful} disabled={pending} data-tip-answer="USEFUL" onClick={() => { answer('USEFUL') }} />
          <IconButton icon="dislike" label={words.notNow} disabled={pending} data-tip-answer="NOT_NOW" onClick={() => { answer('NOT_NOW') }} />
        </span>
        {variant === 'full' && <a className={styles.link} href={routeToHash({ name: 'lessons' })}>{words.allLessons} <Arrow towards="end" /></a>}
      </div>
    </aside>
  )
}

/** The tips shown in one slot — of the moment of one card, when `cardId` names it. */
export function TipSlot({ slot, variant, cardId = null }: { slot: LessonSlot; variant: TipVariant; cardId?: string | null }) {
  const tips = useTips()
  const shown = (tips?.tips ?? []).filter((tip) => tip.slot === slot && (cardId === null || tip.card_id === cardId))
  if (shown.length === 0) return null
  return (
    <div className={styles.slot} data-tip-slot={slot}>
      {shown.map((tip) => <TipCard key={tip.impression_id} tip={tip} variant={variant} />)}
    </div>
  )
}

/** The day's top: PRE_SESSION's tip in full, then the moments of no card, compact — today's tab only. */
export function TipsAtTop() {
  return (
    <>
      <TipSlot slot="TODAY_TOP" variant="full" />
      <TipSlot slot="TODAY_COMPACT" variant="compact" />
    </>
  )
}
