import type { ReactNode } from 'react'

import { sentence } from '../../../../app/locale/isolate.ts'

/**
 * Screenshots: the drop zone, the strip in a card form, the thumbnails on a card, and the viewer —
 * `FARSI_COPY_REVIEW.md` §6. Byte-identical to what they said before 12b-3: `strip-focus.spec.ts`,
 * `images.spec.ts` and `card-interaction.spec.ts` press these names, and `paste-order.spec.ts` and
 * `keyboard-and-drafts.spec.ts` read the notices.
 *
 * A position is two figures, `1 of 3`, passed as numbers counted from one.
 */
const of = (index: number, count: number): string => `${String(index)} of ${String(count)}`

const en = {
  drop: {
    /** The keys arrive as one element — `Ctrl`+`V` — so they stay one left-to-right run. */
    hint: (keys: ReactNode): ReactNode => sentence('Paste a screenshot with ', keys, ', or drop one here.'),
    add: 'Add image',
    /** FIELD-1A (D-577) — §68, **APPROVED 2026-10-18**. */
    paste: 'Paste image',
    /** SHOT-1 part B (D-1082) — §145, **APPROVED 2026-11-23**: the press that arms the box, and its status line while armed. */
    wait: 'Wait for a picture',
    waiting: 'Waiting for a picture — copy one anywhere; it lands here when you come back to the journal. Esc stops.',
    /** SHOT-1 part A (D-1083) — §146, **APPROVED 2026-11-23**: the press, its tooltip (the limits), the crop's name and its one hint line. */
    window: 'From a window',
    windowTip: 'One picture of a window you choose. The browser asks which window every time; a minimised window gives no picture.',
    cropLabel: 'The window’s picture',
    crop: 'Drag over the part to keep — Enter keeps it (with no drag, the whole picture). Esc drops it.',
  },
  strip: {
    adding: 'Adding…',
    alt: (index: number, count: number): string => `Screenshot ${of(index, count)}`,
    earlier: (index: number, count: number): string => `Move screenshot ${of(index, count)} earlier`,
    later: (index: number, count: number): string => `Move screenshot ${of(index, count)} later`,
    remove: (index: number, count: number): string => `Remove screenshot ${of(index, count)}`,
    /** UX-12 item 5 (D-1113; §154, APPROVED): a thumbnail's number, written as a reference to it is. */
    number: (at: number): string => `Image ${String(at)}`,
    renumbered: 'The pictures were reordered — “image N” in the text now means the picture in place N.',
  },
  card: {
    open: (index: number, count: number): string => `Open screenshot ${of(index, count)}`,
  },
  viewer: {
    title: (index: number, count: number): string => `Screenshot ${of(index, count)}`,
    previous: 'Previous',
    next: 'Next',
  },
  notice: {
    notAnImage: 'That was not an image, so nothing was added. Screenshots only — PNG, JPEG, WebP or GIF.',
    stillSaving: 'The card is saving, so that screenshot was not added. Add it again once it has saved.',
    /** `staged.test.ts` pins this one, through the error that carries it. */
    stillAdding: 'A screenshot is still being added.',
    attach: 'Could not attach that image.',
    /** FIELD-1A (D-577) — §68, **APPROVED 2026-10-18**. */
    clipboardDenied: 'Clipboard access was not given.',
    /** SHOT-1 part A (D-1083) — §146, **APPROVED 2026-11-23**. */
    noWindow: 'No window was chosen, so nothing was added.',
    captureFailed: 'No picture came from that window — a minimised window gives none. Nothing was added.',
  },
}

export default en
