import { AI_IMAGE_TYPES, type AiQuestion } from '../../../shared/ai/wire.ts'

/**
 * **A screenshot on its way to Claude** (AI-1A, D-797). The box stages it as a card form does (`useStagedImages`); it
 * is sent as base64 with the question and kept nowhere on the server — only when he saves the answer as #analysis
 * does it go to that card, through the card's own image route.
 */
export const AI_IMAGE_BYTES_MAX = 5 * 1024 * 1024

export type ImageProblem = 'imageType' | 'imageTooLarge'

export function imageProblem(file: Pick<File, 'type' | 'size'>): ImageProblem | null {
  if (!AI_IMAGE_TYPES.some((type) => type === file.type)) return 'imageType'
  return file.size > AI_IMAGE_BYTES_MAX ? 'imageTooLarge' : null
}

export async function imageOf(file: File): Promise<AiQuestion['images'][number]> {
  const type = AI_IMAGE_TYPES.find((one) => one === file.type)
  if (type === undefined) throw new Error('not an image the API reads')
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { resolve(typeof reader.result === 'string' ? reader.result : '') }
    reader.onerror = () => { reject(reader.error ?? new Error('the file was not read')) }
    reader.readAsDataURL(file)
  })
  return { media_type: type, base64: url.slice(url.indexOf(',') + 1) }
}
