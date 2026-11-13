import { routeToHash } from '../../app/routes.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { COMPLETION_WORDS } from './locale/index.ts'
import styles from './Completion.module.css'

/**
 * **The way in from «آمار»** (PLAYS-1B item 1, D-996): beside a never-tagged row — «انتخاب نشده» in the per-play table and
 * in the missed plans' — a link to «تکمیل داده‌ها» for the same account and the page's own range, so the rows it lists
 * are those the row counted (and the plans with no play beside them).
 */
export function CompleteLink({ accountId, from, to }: { readonly accountId: string; readonly from: string; readonly to: string }) {
  const words = useWords(COMPLETION_WORDS)
  return <a className={styles.link} href={routeToHash({ name: 'complete', accountId, from, to })} data-complete-link>{words.title}</a>
}
