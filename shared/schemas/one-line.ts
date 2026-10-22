/**
 * **Every line break Unicode has, and the tab and NUL** — refused in every one-line text the journal keeps (a mood's
 * note, a day end's note, the FIRST_TOUCH warning): wider than the tables' four, because a pasted U+2028 would split
 * day.md's line and every write passes its schema before the table (`data-integrity-reviewer`, D-619). Its own file so
 * a schema that `day-mood.ts` itself reads can use it without a cycle.
 */
export const NOT_ONE_LINE = /[\0\t\n\r\v\f\u0085\u2028\u2029]/
