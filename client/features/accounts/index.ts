/**
 * **The accounts feature's door** (C11). Only what another feature needs passes here — today the one rule of which
 * account an address names (BATCH 7 session 3, item 00; scope-warden: nothing else is re-exported until a caller asks).
 */
export { addressedAccountOf } from './addressedAccount.ts'
/** Every account, read — «جست‌وجو»'s bar names the one it searches (SEARCH-1, D-1177). */
export { listAccounts } from './api.ts'
