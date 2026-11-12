/**
 * **The «≈» lines of a prep plan's text** (UX-8 A1/A1b, D-977). A plan made from a prep level is written before its
 * trigger: its entry and stop are approximate figures in its TEXT, never in the boxes, so «ارسال» stays locked until he
 * types the real ones (A2). The chart still draws them — PLAN-LINES-1 reserved the `approx` source for exactly these:
 * dotted, where a typed field is solid (D-960).
 *
 * One list of the two labels the prep card writes, in either language, so the writer (`client/features/prep/locale`)
 * and this reader cannot drift apart. Only the entry and the stop are read (scope-warden's cut): no target row, no
 * other «≈» line. A line he edited is read as he left it — the text is his.
 */
export const APPROX_LABELS = {
  entry: { fa: 'ورود ≈', en: 'Entry ≈' },
  stop: { fa: 'استاپ ≈', en: 'Stop ≈' },
} as const

const FIGURE = /^ ([0-9]+(?:\.[0-9]+)?)(?:$|[ \u00A0(—])/

/** The figure right after a label at the start of a line — the first such line wins; null when none. */
function figureAfter(lines: readonly string[], labels: { readonly fa: string; readonly en: string }): string | null {
  for (const line of lines) {
    for (const label of [labels.fa, labels.en]) {
      if (!line.startsWith(label)) continue
      const found = FIGURE.exec(line.slice(label.length))
      if (found !== null) return found[1] ?? null
    }
  }
  return null
}

/** The approximate entry and stop a plan's text says, as written — null for a line it does not have. */
export function approxFiguresOf(body: string): { readonly entry: string | null; readonly stop: string | null } {
  const lines = body.split(/\r?\n/).map((line) => line.trimStart())
  return { entry: figureAfter(lines, APPROX_LABELS.entry), stop: figureAfter(lines, APPROX_LABELS.stop) }
}
