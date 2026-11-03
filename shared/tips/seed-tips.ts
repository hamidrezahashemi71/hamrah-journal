/**
 * **The two seed lessons the owner named by their number** (MENTOR-1B): T2 «در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه
 * نکن» is the first tip ever shown (SMB7 item 2; his ruling R2: nothing is shown until it is active), and T10 «بگذار استاپ
 * خودش مرا بیرون کند…» leads the rotation while a position is open (SMB7 item 7b; his ruling R6).
 *
 * Known by the source line the seed file gave them (`shared/lessons/seeds/smb-7-mistakes.md`: «MENTOR_NOTES_SMB_7mistakes.md
 * · T2 · WARN»), the one field an import writes and the form shows as «منبع». **These two and no more** (scope-warden): a
 * lesson whose source he rewrites is an ordinary lesson from then on — said beside the form's source box.
 */
const SMB_SOURCE = /^MENTOR_NOTES_SMB_7mistakes\.md · T(\d+) ·/u

const smbNumber = (sourceRef: string | null): number | null => {
  const found = sourceRef === null ? null : SMB_SOURCE.exec(sourceRef)
  return found === null ? null : Number(found[1])
}

/** T2 — the first tip the journal ever shows. */
export const isFirstTip = (lesson: { readonly source_ref: string | null }): boolean => smbNumber(lesson.source_ref) === 2

/** T10 — "Make it stop me out", first in the rotation while a position is open. */
export const isOpenTradeTip = (lesson: { readonly source_ref: string | null }): boolean => smbNumber(lesson.source_ref) === 10
