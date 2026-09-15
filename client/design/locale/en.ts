/**
 * The words more than one feature says — `common.*`, `delete.*` and `errors.*` in `FARSI_COPY_REVIEW.md`. In
 * `design/`, the layer every feature already draws on, so no feature imports another feature's locale for "Try
 * again". The delete dialogs' shared words moved here from the cards locale on 12b-3, when the account's dialog
 * became their second reader.
 */
const en = {
  loading: 'Loading…',
  tryAgain: 'Try again',
  cancel: 'Cancel',
  close: 'Close',
  backToAccounts: 'Back to accounts',
  somethingWrong: 'Something went wrong.',
  requestFailed: (status: number): string => `Request failed (${String(status)})`,
  delete: {
    keep: 'Keep it',
    deleting: 'Deleting…',
    counting: 'Counting what this would remove…',
    cannotUndo: 'This cannot be undone.',
    countError: 'Could not count what this would remove:',
  },
}

export default en
