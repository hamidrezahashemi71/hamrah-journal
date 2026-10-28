# Phase 2 — card interaction: the image lightbox and click-to-open

**Status:** APPROVED. **Owner:** Hamidreza Hashemi · **Written:** 2026-09-12
**Companion to:** `PHASE2_PLAN_CARD_SPEC.md` · **Scheduled:** 11d, before the warnings

---

## 1. What was asked

1. Clicking a screenshot opens a **large preview in a dialog** — not a new browser tab.
2. Clicking the **card itself** opens it.

Both are daily-use quality on the surface he touches most. The journal is screenshots; a screenshot
he cannot enlarge without leaving the app is a screenshot he will not look at.

## 2. Build them in the same session, and the reason is not convenience

Images live **inside** cards. The moment the card surface is clickable, every click on an image is
also a click on the card. Built in separate sessions, the second one arrives to find the first has
already claimed the event, and the fix is a propagation patch written by someone who did not design
the first handler.

They are one interaction model, and there is exactly one place where the two rules meet. Design it
once.

---

## 3. Click-to-open — do **not** make the card a button

The obvious implementation is `<button>` around the card. It is wrong, for a reason that shows up
immediately in this app: a card already contains buttons, images and editable regions, and a button
may not contain interactive elements. Screen readers flatten the whole card into one label, and the
keyboard paths repaired in day 10's punch list (B1, B3) break.

**The pattern instead:**

- **One real control** is the opener — the card's title or its timestamp, a proper `<button>` with
  an accessible name. That is what the keyboard and assistive tech use, and it is the only thing in
  the tab order.
- **The card's surface** carries a click handler that delegates to that same control. It is a
  convenience for the mouse, adds nothing to the tab order, and is invisible to assistive tech.

`cursor: pointer` on the card is then honest rather than a lie about what is focusable.

### Clicks the card must ignore

| | why |
|---|---|
| a click on an **image** | opens the lightbox instead — §4 |
| a click on any **button, link or drag handle** | it has its own job |
| a click that ends a **text selection** | he was reading, not opening |
| a click inside the card's **prose body** | a double-click selects a word, and its first click must not open the card. Added after 11d, D-136 |

The selection case is the one that gets skipped and is the most annoying in practice: select a few
words of an analysis, release the mouse, and the card opens. Guard it — either
`getSelection().isCollapsed` at click time, or a pointer-travel threshold between down and up.

Implement the first three as a single `closest()` check against an opt-out marker rather than three
special cases, so the fourth kind of interactive child added later is covered without anyone
remembering this file.

## 4. The lightbox

**Use the native `<dialog>` element.** Focus trap, `Escape`, and the backdrop come with it; a
hand-rolled modal reimplements all three and gets one of them wrong. No library — that would need a
line in `ARCHITECTURE.md` saying what it replaced.

| | |
|---|---|
| **Source** | the **full image** (`file_path`), never the thumbnail (`thumb_path`) |
| **Size** | natural size, capped to the viewport. Never upscaled past 100% |
| **Escape / backdrop click** | closes |
| **Focus on close** | returns to the image that opened it |
| **← / →** | moves between the images **of that card**, in card order |
| **Caption** | the file's original name, if there is one. Nothing else — this is a viewer |

**The thumbnail trap, stated because it is silent:** the cards render `thumb_path` (~400px WebP). A
lightbox that reuses the element's `src` looks like it works and shows a 400px image scaled to 1400px
— blurry, and blurriest on exactly the chart detail he opened it to read. It must fetch the original.
Assert it in the test: the dialog's `src` is the full path, not the thumb.

## 5. Out

- No zoom, pan, or rotate. He is looking at a chart, not editing it.
- No moving between images of **different** cards. The arrows stay inside one card.
- No download button — the file is already on his disk.
- No changes to how images are stored, named, or uploaded.

## 6. Tests

- The two rules meet: a click on an image opens the lightbox and **does not** open the card.
- A click that ends a text selection opens nothing.
- The dialog loads `file_path`, not `thumb_path`.
- `Escape` closes and focus returns to the originating image.
- Keyboard: the card opens from the keyboard **without** the card surface being in the tab order.
- The day-10 punch-list keyboard paths (B1, B3) still pass — this is the change most likely to
  break them.

Then a real browser. Both of these are interaction, and interaction is where six consecutive
sessions have hidden their worst defect.
