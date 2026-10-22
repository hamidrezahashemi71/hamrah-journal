import type { Challenge } from '../../../shared/prop-challenge/challenge.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { challengeParts } from './challengeText.ts'
import { PROP_CHALLENGE_WORDS } from './locale/index.ts'
import styles from './ChallengeLine.module.css'

/**
 * **The prop challenge on the account header** (PROP-2, D-677): «مرحلهٔ 1 · هدف 10 % · رسیده 3.2 % · روزهای معاملاتی 4
 * از 5 · افت کل 0.4 % از 12 %», inside the balance tile — and above it, once breached, the simulation rule's banner
 * (RESET_ROADMAP §2) until he archives the account. It warns; nothing is blocked. Nothing at all without a phase.
 */
export function ChallengeLine({ challenge, hidden }: { challenge: Challenge | null; hidden: string | null }) {
  const words = useWords(PROP_CHALLENGE_WORDS)
  if (challenge === null) return null
  const parts = challengeParts(challenge, words, hidden)
  const { breached } = challenge
  return (
    <>
      {breached !== null && (
        <span className={styles.banner} role="alert" data-prop-breach={breached.rule}>
          <strong>{words.banner}</strong>
          <span className={styles.detail}>{words.breachDetail(words.breachOf[breached.rule], breached.broker_day)}</span>
        </span>
      )}
      <span className={styles.line} title={words.hint} data-challenge>
        {parts.map((part, index) => <span key={index}>{index > 0 ? ' · ' : ''}{part}</span>)}
      </span>
    </>
  )
}
