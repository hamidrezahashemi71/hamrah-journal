import type { ReactNode } from 'react'

import type { RefusalPart } from '../../../../shared/scan/plan-block-refusal.ts'
import { ltr } from '../../../app/locale/isolate.ts'

/** One part of a refusal on screen: his words as they run, a figure or a key isolated left to right. */
export const drawnPart = (part: RefusalPart): ReactNode => (typeof part === 'string' ? part : ltr(part.ltr))
