import { useWords } from '../../app/locale/useWords.ts'
import { useBalanceVeil, type PageMoney } from './dayRules.ts'
import { EyeButton } from './EyeButton.tsx'
import { DAY_RULES_WORDS } from './locale/index.ts'
import { pageEyeOf, pressPageEye } from './pageEye.ts'

/**
 * **A page's own eye** (STATS-EYE-1, D-1156) — «آمار»'s, above its blocks beside the period: it hides or shows the money
 * of every block under the page's `PageMoney`, and lifts a hidden balance only by the header's own look, counted once
 * (`pageEye.ts`' table). The page holds its choice (`onMoney`); the eye reads the veil of `accountId`'s own rules (D-1144)
 * and draws nothing while they are on their way or are another account's. Its words are the header eye's, approved —
 * FARSI_COPY_REVIEW §162.
 */
export function PageEye({ accountId, onMoney }: { accountId: string; onMoney: (money: PageMoney) => void }) {
  const veil = useBalanceVeil(accountId)
  const words = useWords(DAY_RULES_WORDS).eye
  const offer = pageEyeOf(veil)
  if (offer === null) return null
  return (
    <EyeButton
      offers={offer.offers}
      label={offer.offers === 'hide' ? words.hide : words.show}
      onPress={() => { pressPageEye(offer, veil, onMoney) }}
      marker={{ 'data-page-eye': accountId }}
    />
  )
}
