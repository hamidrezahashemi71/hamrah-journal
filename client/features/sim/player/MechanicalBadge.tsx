import { useWords } from '../../../app/locale/useWords.ts'
import { PLAYER_WORDS } from './locale/index.ts'
import styles from './Player.module.css'

/**
 * **«مکانیکی» — on a card the simulator's player wrote** (SIM-4; P5: an automatic creation is never presented as his
 * decision). Where his actions would be: no edit, no delete, no record — the card is the player's record.
 */
export function MechanicalBadge() {
  const words = useWords(PLAYER_WORDS)
  return <span className={styles.badge} data-mechanical-badge>{words.badge}</span>
}
