import type { Page } from '@playwright/test'

import type { CardKindId } from '../shared/card-kinds/types.ts'

/**
 * **What each form spec types, and how it reads the screen back.** Shared by `round-trip.spec.ts`
 * (screen → reload → screen) and `display-vs-record.spec.ts` (screen → the row the server holds).
 *
 * Moved out of the round-trip spec on 11d, not reshaped: the two specs ask different questions of the
 * same recipes, and two copies of the recipes would drift the way four copies of `openADay` did
 * (D-111). The new cases at the end are the ones the display-vs-record rule needed — cases where a
 * field is **never touched**, which is where all four defects in `ADDENDUM_display_vs_record.md` lived.
 */

export type Step = { readonly label: string; readonly fill: string } | { readonly label: string; readonly select: string }

export interface FormCase {
  readonly kind: CardKindId
  readonly name: string
  readonly steps: readonly Step[]
}

/** Every kind's time box is typed as bare digits, so `normaliseTimeInput` is in the loop too. */
export const TIME: Step = { label: 'Time', fill: '1430' }

/**
 * One entry per case, **at least one per kind** — asserted against `CARD_KIND_IDS`, so a sixth kind
 * with no recipe fails rather than arriving uncovered.
 *
 * Values are typed in the format the form writes back (`0.50`, not `0.5`). A reformatted number is
 * not data loss, and a test that flagged it would be a test people learn to ignore.
 */
/** He picks gold. With two instruments the journal no longer picks one for him (D-273, D-305). */
const PICK_GOLD: Step = { label: 'Symbol', select: 'XAUUSD' }

export const CASES: readonly FormCase[] = [
  {
    kind: 'ANALYSIS',
    name: 'every field',
    steps: [
      { label: 'Entry', fill: 'XAUUSD روند صعودی، منتظر پولبک' },
      { label: 'Timeframe', select: 'H4' },
      TIME,
    ],
  },
  {
    /** UX-4: an AI's reading, with its name. The name box exists only once the select says AI. */
    kind: 'ANALYSIS',
    name: 'written by an AI, with its name',
    steps: [
      { label: 'Entry', fill: 'Gold: higher low on H4, watching 4400' },
      { label: 'Timeframe', select: 'H4' },
      { label: 'Written by', select: 'AI' },
      // Since SET-1 the name is picked from the Settings list: the option's value is the source's id — the seeded `Claude`.
      { label: 'AI name', select: 'a15c0000-0000-4000-8000-000000000001' },
      TIME,
    ],
  },
  {
    kind: 'PLAN',
    name: 'every field, sized by risk and then by hand',
    steps: [
      { label: 'Notes', fill: 'فروش در مقاومت لندن' },
      { label: 'Symbol', select: 'XAUUSD' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Timeframe', select: 'M15' },
      { label: 'Entry', fill: '4394.12' },
      { label: 'Stop', fill: '4399.12' },
      { label: 'Target', fill: '4380.00' },
      { label: 'Risk %', fill: '0.50' },
      { label: 'Risk amount', fill: '30.00' },
      // Last, so D-083 is in the loop: a typed volume writes back the percentage it really risks.
      { label: 'Volume (lots)', fill: '0.08' },
      // 0030 (PLAN-1): the play he means to take it with (PLAY-1A's chips), and his own name for the scenario — Farsi, as he would type it.
      { label: 'Play', select: 'SP2L@1.0' },
      { label: 'Scenario name', fill: 'فروش از سقف' },
      TIME,
    ],
  },
  {
    /**
     * D-101's exact shape: a direction and a percentage, and no price at all. The first cut of
     * `positionPayload` nulled both on the way out, with no error, because neither is ever
     * "unparseable". This case is what would have caught it.
     */
    kind: 'PLAN',
    name: 'a direction and a risk, no prices yet',
    steps: [
      { label: 'Notes', fill: 'منتظر لندن' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Risk %', fill: '2.00' },
      TIME,
    ],
  },
  {
    /**
     * **The Symbol box must never show what the save will not write** (11c″). Neither of these two
     * cases touches Symbol, which is exactly what every case above did — and why none of them could
     * see that a new plan displayed `XAUUSD` and saved no symbol at all, reopening as `—`.
     *
     * Words only: no position, so no symbol — on screen at save, and after the reload.
     */
    kind: 'PLAN',
    name: 'words only, Symbol never touched',
    steps: [{ label: 'Notes', fill: 'منتظر لندن، هنوز معامله‌ای نیست' }, TIME],
  },
  {
    /**
     * One price and nothing else: a position, so the symbol is written.
     *
     * **Day 22 changed this case's claim** (D-306). It was *"Symbol never touched"*, and proved the single
     * instrument was the one shown and written. With two instruments nothing is defaulted and the Entry
     * box is inert until a symbol is chosen (`no-default-instrument.spec.ts` proves that), so the case now
     * picks gold and proves an entry-only position writes the symbol he picked.
     */
    kind: 'PLAN',
    name: 'an entry only, Symbol picked',
    steps: [{ label: 'Notes', fill: 'Sell zone' }, { label: 'Symbol', select: 'XAUUSD' }, { label: 'Entry', fill: '4394.12' }, TIME],
  },
  {
    /**
     * 11d, A4's shape on a card. A 13.00 stop at 1% of 10,000 sizes to 0.07 lot, which risks 91.00 —
     * not the 100.00 asked for. Only one of those two numbers is a request, and a box he can type in
     * is where requests live.
     */
    kind: 'PLAN',
    name: 'a stop the lot step does not divide, risk never touched',
    // Gold picked by hand: with two instruments the journal no longer picks one (D-273, D-305).
    steps: [{ label: 'Notes', fill: 'Buy the dip' }, PICK_GOLD, { label: 'Entry', fill: '4394.12' }, { label: 'Stop', fill: '4381.12' }, TIME],
  },
  {
    /**
     * 11d. Risk said in money that is not a whole basis point of the balance: 150.37 of 10,000 is
     * 1.5037%, and the row stores basis points. Whether what he typed can come back is the question.
     */
    kind: 'PLAN',
    name: 'risk said in money that is not a whole basis point',
    steps: [
      { label: 'Notes', fill: 'Sized in dollars' },
      PICK_GOLD,
      { label: 'Entry', fill: '4394.12' },
      { label: 'Stop', fill: '4381.12' },
      { label: 'Risk amount', fill: '150.37' },
      TIME,
    ],
  },
  {
    kind: 'TRADE',
    name: 'every field',
    steps: [
      { label: 'Notes', fill: 'Filled on the retest' },
      { label: 'Symbol', select: 'XAUUSD' },
      { label: 'Direction', select: 'SHORT' },
      { label: 'Timeframe', select: 'M5' },
      { label: 'Entry', fill: '4394.12' },
      { label: 'Stop', fill: '4399.12' },
      { label: 'Target', fill: '4380.00' },
      { label: 'Volume (lots)', fill: '0.03' },
      TIME,
    ],
  },
  {
    /** 11d. D-120's twin on the other position kind: nothing about the position was said. */
    kind: 'TRADE',
    name: 'words only, no position touched',
    steps: [{ label: 'Notes', fill: 'Missed it — no fill' }, TIME],
  },
  {
    kind: 'RESULT',
    name: 'every field',
    steps: [
      { label: 'Profit', fill: '125.50' },
      { label: 'Loss', fill: '12.25' },
      { label: 'Entry', fill: 'بسته شد در تارگت اول' },
      TIME,
    ],
  },
  {
    kind: 'NOTE',
    name: 'every field',
    steps: [{ label: 'Note', fill: 'جلسه نیویورک آرام بود' }, TIME],
  },
  {
    /** UX-4: marked as an AI's and the name left empty — the row holds AI and no label. */
    kind: 'NOTE',
    name: 'an AI’s, its name left empty',
    steps: [{ label: 'Note', fill: 'Summary of the session' }, { label: 'Written by', select: 'AI' }, TIME],
  },
]

/** The dialog as it stands: every labelled control, and every figure in a read-out. */
export interface ScreenState {
  /** `label → value`, read through `label[for]`. */
  readonly values: Record<string, string>
  /** Labels seen twice — two boxes with one name make half of any comparison meaningless (D-098). */
  readonly duplicates: readonly string[]
  /**
   * `figure label → text` for every figure in a live read-out (`RiskReadout`): `Risk`, `R:R`, `Size`.
   *
   * Read because a trade's `risk_pct_bp` is shown **only** here, and that is exactly where 11c″'s
   * reviewer finding lived — a stored 1.00% beside a read-out saying no risk could be computed.
   */
  readonly figures: Record<string, string>
}

/**
 * Every labelled control in the dialog, plus the read-out figures.
 *
 * Read through `label[for]`, which is how `Field` associates every control it renders, so a new box
 * added to any form is swept in without this file being edited — the point of reading the screen
 * rather than a list. A figure is any `<span>` child of a live region: a label span, a value span, and
 * whatever notes follow them — which is how `RiskReadout` draws one; a new figure is swept in the same way.
 *
 * ## It throws on anything it cannot read — it never skips (12b, D-151)
 *
 * The first cut `continue`d past a control that was not an input, textarea or select, and past a figure
 * that was not exactly two spans. So a component swap — Radix Select renders a `<button>` (D-149) — or a
 * warning note beside a figure (D-140, a third span) would have **silently removed that field from every
 * comparison** in `display-vs-record.spec.ts` and `round-trip.spec.ts`, and both would have gone on
 * passing: §7's banner in its fifth form, a suite green while testing less than it claims.
 *
 * Throwing here, rather than returning a list a spec must remember to assert, fails every caller without
 * any spec file being edited. Two exemptions, each by name: a file input (a screenshot is not a field
 * the row records), and a live region's non-span children (the refusal `<p>`, a sentence and not a figure).
 */
export async function readForm(page: Page): Promise<ScreenState> {
  const { unreadable, ...state } = await page.getByRole('dialog').evaluate((dialog) => {
    const values: Record<string, string> = {}
    const duplicates: string[] = []
    const figures: Record<string, string> = {}
    const unreadable: string[] = []

    for (const label of Array.from(dialog.querySelectorAll('label'))) {
      const name = (label.textContent ?? '').trim()
      const control = label.htmlFor === '' ? null : document.getElementById(label.htmlFor)
      if (control instanceof HTMLInputElement && control.type === 'file') continue

      /**
       * **A Radix trigger reports its value as `data-value`** (13b-2). It is a `<button>`, so it has no
       * `.value` to read, and its text is the *label* — `Short`, or `فروش` — where the row holds `SHORT`.
       * Reading the text would compare a word against a value: green in English, red in Farsi, and wrong
       * in both. `SelectMenu` writes the attribute from the same expression it hands Radix, so what the
       * DOM reports and what the control holds cannot drift apart.
       *
       * A `<button>` *without* one is still unreadable. This must keep failing loudly rather than quietly
       * skipping a field (D-151) — that guard is the only reason this swap could be made safely at all.
       */
      const chosen = control instanceof HTMLButtonElement ? control.dataset.value : undefined
      // A tick reports whether it is ticked (session 6): its `.value` is "on" either way, which would compare nothing.
      const ticked = control instanceof HTMLInputElement && control.type === 'checkbox' ? String(control.checked) : undefined
      const native =
        control instanceof HTMLInputElement ||
        control instanceof HTMLTextAreaElement ||
        control instanceof HTMLSelectElement ||
        control instanceof HTMLOutputElement // a figure where a box would be: a plan's second half (PLAN-PARTS-2)
          ? control.value
          : undefined
      const read = chosen ?? ticked ?? native
      if (read === undefined) {
        unreadable.push(`label "${name}" is for ${control === null ? 'no element' : `a <${control.tagName.toLowerCase()}>`}, which has no value to read`)
        continue
      }

      if (Object.hasOwn(values, name)) duplicates.push(name)
      values[name] = read
    }

    /**
     * **The #note editor (NOTE-1A) is no labelled control either**: a contenteditable textbox named by `aria-label`. It is
     * read by that name, its value its paragraphs' text joined by line breaks — exactly what the body stores — never
     * skipped, and an unnamed one is unreadable, as an unlabelled box is.
     */
    for (const box of Array.from(dialog.querySelectorAll<HTMLElement>('[role="textbox"][contenteditable]'))) {
      const name = box.getAttribute('aria-label') ?? ''
      if (name === '') {
        unreadable.push('a rich text box has no name')
        continue
      }
      if (Object.hasOwn(values, name)) duplicates.push(name)
      values[name] = Array.from(box.children).map((paragraph) => paragraph.textContent).join('\n')
    }

    /**
     * **A folded day and time is no labelled control either** (UX-13 item 11-1, D-1172): in a small window — and every e2e
     * runs at 1280 × 720, which is one — a #note's and an #analysis' Day, «Happened on» and Time are ONE line of labelled
     * values (`dt` then `dd`). Each is read under its own label, so `screen-vs-row.ts` keeps Day and Time non-optional for
     * every kind; a name with no value beside it is unreadable, never skipped.
     */
    for (const line of Array.from(dialog.querySelectorAll<HTMLElement>('[data-when-folded] dl'))) {
      for (const term of Array.from(line.querySelectorAll('dt'))) {
        const name = (term.textContent ?? '').trim()
        const value = term.nextElementSibling
        if (value?.tagName !== 'DD') {
          unreadable.push(`the folded line's "${name}" has no value beside it`)
          continue
        }
        if (Object.hasOwn(values, name)) duplicates.push(name)
        values[name] = (value.textContent ?? '').trim()
      }
    }

    // A chip group (GREEN-3) is no labelled control: it is read by its name and the value it reports — never skipped.
    for (const group of Array.from(dialog.querySelectorAll<HTMLElement>('[data-chips]'))) {
      const name = group.getAttribute('aria-label') ?? ''
      const read = group.dataset.value
      if (read === undefined) {
        unreadable.push(`the chip group "${name}" reports no data-value`)
        continue
      }
      if (Object.hasOwn(values, name)) duplicates.push(name)
      values[name] = read
    }

    for (const region of Array.from(dialog.querySelectorAll('[aria-live]'))) {
      for (const figure of Array.from(region.children)) {
        if (figure.tagName !== 'SPAN') continue
        const [name, value] = Array.from(figure.children)
        if (name?.tagName !== 'SPAN' || value?.tagName !== 'SPAN') {
          unreadable.push(`a figure reading ${JSON.stringify((figure.textContent ?? '').trim())} is not a label span then a value span`)
          continue
        }
        figures[(name.textContent ?? '').trim()] = (value.textContent ?? '').trim()
      }
    }

    return { values, duplicates, figures, unreadable }
  })

  if (unreadable.length > 0) {
    throw new Error(`readForm cannot read everything on this form, so a comparison would silently skip it:\n  ${unreadable.join('\n  ')}`)
  }
  return state
}

/**
 * **Choose a value in a dropdown, whichever kind of dropdown it is** (13b-2, D-182's sanctioned edit).
 *
 * Symbol and Direction are `@radix-ui/react-select` from 13b-2; Timeframe and account type are still
 * native `<select>`s and stay that way. One helper covers both, rather than each spec knowing which is
 * which: a recipe says *what a person picks*, and which widget implements it is not the recipe's business.
 *
 * **The option is found by `data-value`, never by its label.** So the recipes keep naming the value the
 * row stores (`SHORT`) rather than the word on screen (`Short`, and `فروش` under Farsi), and the whole
 * comparison stays in record space — where `screen-vs-row.ts` built it, and the only place it is true in
 * both languages.
 */
export async function pick(page: Page, label: string, value: string): Promise<void> {
  const control = page.getByRole('dialog').getByLabel(label, { exact: true })
  // A chip group (PLAY-1A's play): the chip of that value, pressed — by `data-chip`, the value the row stores.
  if ((await control.getAttribute('data-chips')) !== null) {
    await control.locator(`[data-chip="${value}"]`).click()
    return
  }
  if ((await control.evaluate((element) => element.tagName)) === 'SELECT') {
    await control.selectOption(value)
    return
  }
  await control.click()
  await page.locator(`[role="option"][data-value="${value}"]`).click()
}

/** The boxes a small window folds into one line (UX-13 item 11-1, D-1172) — `CardWhenFields`' three labels. */
const WHEN_LABELS: ReadonlySet<string> = new Set(['Day', 'Happened on', 'Time'])

/**
 * **The ONE way a spec reaches a #note's or an #analysis' Day and Time** (UX-13 item 11-1, D-1172; data-integrity-reviewer's
 * MAJOR 2 on the plan). Every e2e runs at 1280 × 720 — a small window, under 800 px high — where those two kinds' day and
 * time are one folded line with a press that opens the boxes in place. This presses it when the dialog's line is folded and
 * does nothing on any other form, so a spec says *what a person fills* and never which window it is in. The boxes stay
 * open for the rest of that form's life.
 */
export async function openWhenFields(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-when]').waitFor()
  const change = dialog.locator('[data-when-folded] [data-when-change]')
  if ((await change.count()) === 0) return
  await change.click()
  await dialog.getByLabel('Day', { exact: true }).waitFor()
}

/** One recipe step, as a person does it: fill and move on, or pick an option. */
export async function apply(page: Page, step: Step): Promise<void> {
  if (WHEN_LABELS.has(step.label)) await openWhenFields(page)
  if ('select' in step) {
    await pick(page, step.label, step.select)
    return
  }
  const control = page.getByRole('dialog').getByLabel(step.label, { exact: true })
  await control.fill(step.fill)
  // Blur, as a person moving to the next box does — the time field normalises on blur (D-079).
  await control.press('Tab')
}
