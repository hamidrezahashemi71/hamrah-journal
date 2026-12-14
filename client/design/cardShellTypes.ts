import type { DragEvent, ReactNode } from 'react'

import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'

/**
 * **What `CardShell` is handed** — every slot and variant of the row, and the shapes its callers build (UX-12B, commit 3:
 * the shell stood at 250 lines; moved here unchanged, so the row itself can be read on one screen).
 */

/**
 * What the shell reads of a kind (D-541; UX-11 item 5, D-1040): its id — an attribute for the specs, never a branch —
 * its name, already in the language in force (the registry's `kindChipOf`), and its accent. Never the hashtag: that is
 * the exports' token. The day's review, which is no card kind, hands its own.
 */
export interface KindChip {
  readonly id: string
  readonly name: string
  readonly accent: CardKindDefinition['accent']
}

export interface CardShellProps {
  kind: KindChip
  /**
   * **A mark INSIDE the kind's chip, after its name** (UX-13 item 3, D-1165) — in every density, so the actions never cover
   * it (D-762). The kind's View decides it, never the shell: today a #trade's live sign. Absent, the chip is the name alone.
   */
  sign?: ReactNode
  /** The clock time as the user wrote it, e.g. '23:30'. */
  time: string
  /** The full instant behind it, so `<time>` is machine-readable and not just a string. */
  dateTime?: string
  /**
   * The instant's date, shown under the time — passed only when it differs from the day this row
   * is filed under.
   *
   * Almost always absent, which is the point: a row whose date disagrees with its tab is either
   * the New York close (correct, and worth being able to see) or a mistake (which was invisible
   * and therefore permanent until it could be seen). Ordering is by instant, so a date nothing
   * displays is a row sorted by a value the reader cannot check.
   */
  dateNote?: ReactNode
  /**
   * A second clock under the time — the broker's own stamp on a card a deal filled (day 23A). Built by the
   * kind and placed here, like `dateNote`; the shell neither reads nor formats it.
   */
  stamp?: ReactNode
  meta?: ReactNode
  amount?: ReactNode
  /**
   * **A kind's few figures, read at a glance while the card is folded** (UX-12 item 10, D-1109) — one element whose children
   * are the figures. Drawn on the header's row, after the lead, while the lead's whole natural width, the figures and the
   * corner fit it (measured, `useGlanceFit`, never a breakpoint); otherwise on a line of its own right under `summary`.
   * Never truncated; not drawn on an open or a compact row. The shell never asks which kind it has: a #plan's three prices.
   */
  glance?: ReactNode
  balance?: ReactNode
  actions?: ReactNode
  /**
   * The card's screenshots, under its text.
   *
   * Threaded like `actions` and `dateNote`: built by the list, placed by the kind (D-040). The
   * shell does not know whether this kind has images — `hasImages` on the definition is what
   * decides, and the list reads it (D-051).
   */
  media?: ReactNode
  /**
   * **Folding** (14c, D-208). Absent, the row is drawn exactly as before; present, a chevron in the header folds
   * the text and screenshots away and leaves the header and `summary` — the line that still says what the card is.
   */
  fold?: CardFold | undefined
  /**
   * **His marks on a card** (FIELD-1D, D-595): its ★, its tags' chips and the «…» menu that sets them. Built by the list,
   * placed by the kind — `actions`' threading (D-040) — and drawn the same on a folded card, since the header stays.
   */
  marks?: CardMarks | undefined
  /**
   * **A card that no longer acts** (UX-8 A6, D-980) — an explicit variant, decided by the kind (a #plan he let go of or
   * marked missed), never by the shell: its words and its hashtag step down one ink, by tokens only. Absent is `active`.
   */
  tone?: 'active' | 'inactive' | undefined
  /**
   * **The row's ground** (UX-11 items 16 and 17, D-1065) — an explicit variant, decided by the kind's View, never by the
   * shell: `plain` (absent) as every card; `breathing` — between the page and the hover ground over 3.5 s, held at the
   * hover ground under reduced motion; `profit` / `loss` — the theme's own, mixed at 10 % (`--ground-profit` /
   * `--ground-loss`). Never the only channel: the View says the same in words (law 1). `data-ground` names it.
   */
  ground?: CardGround | undefined
  children: ReactNode
}

export type CardGround = 'plain' | 'breathing' | 'profit' | 'loss'

/** What a card's header carries of his own marks: the star before the hashtag, the chips after the meta, the menu before the chevron. */
export interface CardMarks {
  star: ReactNode
  chips: ReactNode
  menu: ReactNode
  /**
   * **The kind chip as the card's drag handle** (LIVE-1 AMENDMENT A) — present on a card he may draw under an older one.
   * The chip is the one part of a header that is always there and never squeezed (D-762), and nothing else on the card
   * becomes draggable, so his text stays selectable (D-136). The keyboard's way is the «…» menu.
   */
  drag?: ChipDrag | undefined
  /**
   * **This card stands where he put it, not at its time** (FEED-MOVE-1, D-1184) — a mark right after the time, in every
   * density; the time beside it is the written one. Absent, the time column is the time alone.
   */
  moved?: ReactNode
}

export interface ChipDrag {
  onDragStart: (event: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
}

/**
 * Whether a row is folded, and what stays when it is. **Built by the list, placed by the kind** — `actions`'
 * threading (D-040) — and the shell still never asks which kind it has.
 *
 * `shown` is an explicit variant (rule 12; UX-11 item 15, D-1064): `open` — everything; `folded` — the header and its
 * `summary`; `compact` — «فشرده», ONE row: the time, the kind and the kind's own one figure (`amount`), with the row's
 * controls — no meta, no tags, no ★, no summary, no second clock or date, no balance rail; a `mark`, when there is one.
 */
export interface CardFold {
  shown: 'open' | 'folded' | 'compact'
  onOpenChange: (open: boolean) => void
  /** Shown only while folded, under the header: the kind's own first line (`CardKindUi.Summary`). */
  summary: ReactNode
  /** Shown only while folded, after `summary` and the glance: what became of the card — its ending, its order, its offer. */
  lines?: ReactNode
  /** Shown only on a compact row, in the kind's chip: one short mark of what its missing lines would say (ORDER-END-1). */
  mark?: ReactNode
  /** The chevron's accessible name, which says what a press will do. */
  label: string
}
