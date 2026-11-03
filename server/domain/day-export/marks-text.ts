import { segmentsOf, type Marks, type Style } from '../../../shared/text-marks/marks.ts'

/**
 * **A card's text in `day.md` with his marks on it** (READ-1, ruling (a): "visible in the feed and in exports too") —
 * bold as Markdown's `**…**`, size and colour as a Pandoc span, `[…]{.large .rust}`, which a reader of the file and an AI
 * both read as written emphasis. Each line of a run is wrapped on its own (emphasis does not cross lines), and the spaces
 * at a run's edges stay outside it (`** word**` is not bold). The text itself is written as it always was — verbatim.
 */
export function markedText(text: string, marks: Marks | null): string {
  return segmentsOf(text, marks).map(({ text: run, style }) => run.split('\n').map((line) => wrapped(line, style)).join('\n')).join('')
}

function wrapped(line: string, style: Style): string {
  const [, lead = '', core = '', trail = ''] = /^(\s*)(.*?)(\s*)$/su.exec(line) ?? []
  if (core === '') return line
  const bold = style.bold === true ? `**${core}**` : core
  const classes = [style.size, style.tone].flatMap((name) => (name === undefined ? [] : [`.${name}`]))
  return `${lead}${classes.length === 0 ? bold : `[${bold}]{${classes.join(' ')}}`}${trail}`
}
