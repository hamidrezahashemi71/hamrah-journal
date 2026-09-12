# Day 8 kickoff — images

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Days 1–7 are done: data layer, domain, API, design system,
account and month screens, card rendering, and full card authoring through the registry. 462 unit +
integration tests, `pnpm verify` green, 48 decisions recorded.

**Today is Day 8: images** — `Ctrl+V` paste, drag-drop, file picker, thumbnails, reorder, per-image
delete with file cleanup.

## Read this first, and understand why it is not a normal day

`SPEC.md` §8 says: **"Day 8 is the day the app beats Telegram."** It is the one day in the plan
marked as never slipping.

The reason is concrete. This app replaces a Telegram channel where he screenshots TradingView and
types a note. Every feature built so far is table stakes — Telegram already does all of it, badly.
**The clipboard paste is the entire competitive claim.** If `Ctrl+V` does not put a screenshot into a
card in one motion, he will keep using Telegram and the previous seven days were wasted.

So: **build the paste path first, before drag-drop, before the picker, before thumbnails.** Have it
working end to end in a real browser against the real database before you start anything else today.

## Read

`CLAUDE.md`, `SPEC.md` (note §8 was amended yesterday), and `ARCHITECTURE.md` — **the whole decision
log, and the ⚠ banner above it**. §5 "Media" is today's specification; read it as normative.

Then load `react-best-practices` and `composition-patterns` before writing components.

## Step 0 — if D-045 is still open, close it before anything else

Day 7 left the instant's date write-once from the form, recorded as D-045 and moved into day 7 by the
amended `SPEC.md` §8. If it is not yet closed and committed, do it now, in `time.ts`, before touching
images. It is correctness, it is a five-line surface, and it will be far more expensive once today's
diff is on top of it.

If it is already closed, say so and move on.

## What `ARCHITECTURE.md` §5 already decided — follow it literally

| Rule | Why it is not negotiable |
|---|---|
| Filenames are **generated UUIDs** under `data/media/YYYY/MM/`; `original_name` is metadata only | a user-supplied name reaching a path is how a filename becomes a path traversal |
| Every resolved path is **verified to stay inside the media root** | same reason; assert it, do not assume it |
| Deletion order is **rows first, then files** | a crash between them leaves an unreferenced file (harmless, sweepable). The reverse leaves a row pointing at nothing — a broken image the user sees |
| Writes are **atomic**: temp file, then rename | a crash mid-upload must not leave a truncated image behind a valid-looking row |
| Thumbnails (~400px WebP) generated on upload, used in **every** list view | this is why a month with 200 screenshots still scrolls |
| `width` and `height` columns are **populated**, not left null | they exist so the layout can reserve space; unpopulated, the day list jumps as every image loads |

## The traps specific to today

**1. `/media` is a new proxy prefix — remember D-039.**
The dev proxy currently forwards `/api` only. Serving image files means a second prefix. D-039 exists
because `client/api/client.ts` was requested as `/api/client.ts`, the proxy swallowed it, and the
result was a blank page that typechecked, linted, passed 403 tests and survived a production build.
The guard test reads the proxy prefixes out of `vite.config.ts` — **make sure it now covers `/media`
too, and that no `client/media/` directory exists.** Adding the prefix without extending the guard
recreates exactly the bug the guard was written for.

**2. Do not hijack every paste.**
Pasting text into the body textarea must still paste text. The handler inspects
`clipboardData.items` and acts only on `type.startsWith('image/')`, letting everything else through
untouched. Verify by hand: paste a paragraph of Farsi into the body, then paste a screenshot, in the
same card.

**3. Which kinds have images comes from the registry, not from you.**
`ARCHITECTURE.md` §3 sketches `hasImages` on `CardKindDefinition`. Check whether it is actually
there. The owner's original specification gives images to **Analysis, Trade and Note** and says
nothing about images on **Result** — a Result card is a time, a profit, a loss and a balance.

Confirm what the registry says today, make `hasImages` real if it is not, and drive the whole image
affordance off it. A hardcoded list of three kinds is rule 7 leakage, and it is the exact thing that
would make a fifth kind cost more than an hour.

**4. Thumbnail generation is today's one architectural decision.**
Two honest options, and they trade differently:

- **Client-side canvas** — the browser already has the image decoded from the clipboard; draw to a
  canvas, export a WebP blob, upload both. No native dependency, nothing to migrate across Node
  versions. Consistent with D-008's spirit. But it trusts the client and needs its own path for a
  file dragged from Explorer.
- **Server-side (`sharp`)** — robust, uniform for every input, does not trust the browser. But it is
  a native binary dependency on Windows, which is the sort of thing that breaks on a Node upgrade
  eighteen months from now.

Decide deliberately, state the trade-off, and record it as a D-number. Do not let it be decided by
whichever you started typing.

**5. Cap the upload size.**
A pasted screenshot is 200–800 KB. An accidentally pasted 20 MB image should be refused with a
readable message, not written. Cheap, and it prevents a class of "why is the app slow" later.

**6. Reorder: ask `scope-warden` before building drag-and-drop.**
Drag-to-reorder is expensive to build well and hostile to keyboards. For two to four images per card,
left/right buttons on each thumbnail are equivalent in practice, accessible for free, and a fraction
of the work. Put both to `scope-warden` and take its verdict.

**7. D-048's count plumbing gets its first non-zero values today.**
The delete confirmation was built to read a real image count from the server, correct at zero. Today
it becomes non-zero. **Verify it in a browser**, not only in tests — that was the whole point of
building the plumbing early.

**8. Acceptance test 1 can finally fail for real.**
`SPEC.md` §6: deleting an account with 2 cards and 3 images leaves zero rows in all three tables
**and zero files under `data/media/`**. Until today there were no files, so the file half of that
test was vacuous. Make it real, and prove it fails if you remove the unlink.

## The sequence

1. Read the three docs, including the full decision log and the ⚠ banner.
2. Close D-045 if it is still open.
3. Plan Day 8 in plan mode, hours per item, **paste path first**. Check your arithmetic.
4. Run **`scope-warden`**. Binding. Include the reorder question and the thumbnail decision.
5. Show me the plan and wait for approval.
6. Build. Test-first for anything with an invariant.
7. Run **`data-integrity-reviewer`** — today is delete paths, file handling and path resolution, so
   it is required, on a different model than the one that wrote the code.
8. `pnpm verify` green, `pnpm test:smoke` green.
9. Append every non-obvious decision to `ARCHITECTURE.md` §6.
10. Stop. Report what is green, what is left, and hours against the budget.

## Done means

He can paste a TradingView screenshot into a card with `Ctrl+V` and save it in one motion; a day with
several images scrolls without jumping; deleting a card or an account leaves no row and no file
behind; and a fifth card kind would still declare whether it has images by setting one field.

Start by reading.
