import type { ReactNode } from 'react'

/** The read screen (READ-1) — `FARSI_COPY_REVIEW.md` §110, APPROVED 2026-11-03; «2 کارت متصل» is his. */
const words = {
  /** The header's note on a card with cards drawn under it — never drawn inline (ruling (c)). */
  attached: (count: number): ReactNode => `${String(count)} attached card${count === 1 ? '' : 's'}`,
  /** The formatting bar, docked at the foot: one row, three controls. */
  /** The «…» menu's command — the keyboard's way to the read screen (DS law 6). */
  read: 'Read',
  bar: 'Format the selected words',
  size: 'Size',
  small: 'Small',
  normal: 'Normal',
  large: 'Large',
  tone: 'Colour',
  amber: 'Amber',
  olive: 'Olive',
  rust: 'Rust',
  none: 'No colour',
  bold: 'Bold',
  select: 'Select words in the text to format them.',
  saveError: 'The formatting was not saved',
  /** A screenshot shown full-frame inside the read screen, and the way back to the card. */
  back: 'Back to the card',
  /** A picture's number — worn at its corner, and its name: the word a reference in the text is written with (UX-12 items 4 + 5; §154). */
  image: (at: number): string => `Image ${String(at)}`,
  /** A picture's press, after its number in its name: smaller still, and back (UX-12 item 4, D-1112; §154). */
  smaller: 'Smaller',
  normalSize: 'Normal size',
  /** The corner icon: the full view — the note editor's approved word. */
  fullScreen: 'Full screen',
}

export default words
