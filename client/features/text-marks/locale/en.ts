/** A card's text and the pictures it names (UX-12 item 5, D-1113) — `FARSI_COPY_REVIEW.md` §154, APPROVED. */
const words = {
  /** **The word a reference to a numbered picture is written with** — «عکس 2», "image 2": data, matched in every pack (C14). */
  pictureWord: 'image',
  /** The link's accessible name — its drawn text is his own. */
  goToPicture: (n: number): string => `Go to image ${String(n)}`,
}

export default words
