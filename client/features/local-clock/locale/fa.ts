import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §87: «نمایش ساعت محلی» is the owner's own (WRAP-3-LIVE brief); «تهران · محلی» and the tooltip are §87's. */
const words: Words<typeof en> = {
  label: 'نمایش ساعت محلی',
  zone: { tehran: 'تهران', local: 'محلی' },
  tip: (clock: string, zone: string): string => `${clock} ${zone}`,
}

export default words
