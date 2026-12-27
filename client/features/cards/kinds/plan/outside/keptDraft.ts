import { draftValuesAt } from '../../../useCardDraft.ts'
import { isDraftOfBlock } from './outsideForm.ts'

/** Whether what a slot holds is this very block's own draft: then a second paste of it brings his typing back. Any other is dropped by the caller, before the form opens. */
export const keepsBlockDraft = (key: string, sha256: string | undefined): boolean => isDraftOfBlock(draftValuesAt(key), sha256)
