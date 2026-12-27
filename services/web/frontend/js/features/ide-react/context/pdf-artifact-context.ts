import { createContext } from 'react'

export type PdfArtifact = { url: string; title: string }
export const PdfArtifactContext = createContext<
  ((artifact: PdfArtifact | null) => void) | undefined
>(undefined)
