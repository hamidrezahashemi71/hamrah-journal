import { Fragment, type ReactNode } from 'react'

import type { Card } from '../../../../../../shared/schemas/card.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { useSettingsLists } from '../../../../settings/lists.ts'
import { useDayCards } from '../../../dayCards.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { setupShown } from './reviewState.ts'
import { setupName } from './setupName.ts'
import styles from './Review.module.css'

/**
 * **Setup · plan · mistakes, on every `#trade` of the day** (session 6, the brief's item 7) — one small line, so a tag
 * he has not given is seen by scanning. A dash stands where he has not answered; the mistakes are named only when
 * there is one, because none recorded is not "none made". A leg with no setup of its own shows its first leg's.
 */
export function ReviewLine({ card }: { card: Pick<Card, 'id' | 'pyramid_id' | 'setup_id' | 'plan_adherence' | 'mistake_tags'> }) {
  const words = useWords(REVIEW_WORDS)
  const setup = setupShown(card, card.setup_id, card.pyramid_id, useDayCards())
  const { setups } = useSettingsLists()
  const mistakes = card.mistake_tags?.length ?? 0

  const parts: ReactNode[] = [
    setup === null
      ? words.line.noSetup
      : setup.inherited ? words.line.setupInherited(setupName(setup.id, words, setups), words.setup.inherited) : words.line.setup(setupName(setup.id, words, setups)),
    card.plan_adherence === null ? words.line.noAdherence : words.line.adherence(words.answer[card.plan_adherence]),
    ...(mistakes === 0 ? [] : [words.line.mistakes(String(mistakes))]),
  ]
  return (
    <p
      className={styles.line}
      dir="auto"
      data-review-line
      data-review-setup={setup?.id ?? ''}
      data-review-adherence={card.plan_adherence ?? ''}
      data-review-mistakes={mistakes}
    >
      {parts.map((part, index) => <Fragment key={index}>{index > 0 && <span aria-hidden="true" className={styles.dot}>·</span>}{part}</Fragment>)}
    </p>
  )
}
