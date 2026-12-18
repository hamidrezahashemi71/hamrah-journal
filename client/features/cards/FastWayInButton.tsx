import { useWords } from '../../app/locale/useWords.ts'
import { IconButton } from '../../design/index.ts'
import { FAST_PLAN_KEY_CAP } from './keymap.ts'
import { CARDS_WORDS } from './locale/index.ts'

/** The way into a kind's slides, as the page hands it to the bar — shut with a reason, or not ready while the day still loads. */
export interface FastWayIn {
  readonly onPress: () => void
  readonly shut: string | null
  readonly ready: boolean
}

/**
 * **«پلن سریع»'s way in: an icon, no label** (FAST-PLAN-1, D-1213; the owner's addition of 2026-12-17) — beside the kind whose form has
 * slides. Named by its tooltip and `aria-label`, with its key; shut, it is `aria-disabled`, keeps its Tab stop, and the same
 * tooltip says why (PAUSE-1 §2.3's door).
 *
 * **Never `disabled`, not even while the day loads**: the slides give the focus back to it just as the day is read again after
 * their save, and a button disabled then loses the focus inside React's own commit, where no blur is heard — its tooltip stayed
 * open behind the send dialog and took the first `Esc` (found in the browser, 2026-12-18).
 */
export function FastWayInButton({ kindName, wayIn, disabled }: { readonly kindName: string; readonly wayIn: FastWayIn; readonly disabled: boolean }) {
  const words = useWords(CARDS_WORDS).kinds
  const open = wayIn.shut === null && wayIn.ready && !disabled
  return (
    <IconButton
      icon="zap" label={words.fast(kindName)} hint={wayIn.shut ?? FAST_PLAN_KEY_CAP} aria-keyshortcuts={FAST_PLAN_KEY_CAP}
      aria-disabled={open ? undefined : true} data-fast-plan-open
      onClick={() => { if (open) wayIn.onPress() }}
    />
  )
}
