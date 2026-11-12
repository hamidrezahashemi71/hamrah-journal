import type { ReactNode } from 'react'

/** The #note editor (NOTE-1A, D-964) — `FARSI_COPY_REVIEW.md` §119, **PROPOSED**. READ-1's bar keeps its own words (§110). */
const words = {
  /** The paragraph row's name, for a screen reader: what the eight buttons do. */
  blocks: 'Shape the paragraph',
  heading: 'Heading',
  subheading: 'Subheading',
  bullet: 'List',
  number: 'Numbered list',
  quote: 'Quote',
  code: 'Code',
  rtl: 'Right to left',
  ltr: 'Left to right',
  /** The dialog filling the window, and back — one button, pressed while it does. */
  full: 'Full screen',
  /** The autosave's line at the foot: the last write, a failure it will retry, or its stop. */
  saved: (time: string): ReactNode => `Saved automatically at ${time}`,
  failed: 'Autosave failed — it tries again.',
  stopped: 'This note changed elsewhere — autosave stopped; your text is kept in this browser.',
  settings: {
    title: 'Note autosave',
    note: 'How often the note open in the editor is saved. Its history records Ctrl+S and closing only.',
    every: 'Every',
    choices: { 15: '15 seconds', 30: '30 seconds', 60: '1 minute', 120: '2 minutes' },
  },
}

export default words
