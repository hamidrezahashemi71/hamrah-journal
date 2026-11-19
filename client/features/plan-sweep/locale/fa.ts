import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §82 (APPROVED with the EXEC-1 plan, 2026-10-23) and §135 (PROPOSED): the sweep's own line on a
 * plan it decided — «— تنظیمات» dropped, the setting it named retired with the sweep (UX-11 item 14, D-1030).
 */
const fa: Words<typeof en> = {
  auto: { WITHDRAWN: 'خودکار کنار گذاشته شد', MISSED: 'خودکار از دست رفته ثبت شد' },
}

export default fa
