import { createContext, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import GenerateLatexDiffModal from '../components/change-list/generate-latex-diff-modal'

type GenerateLatexDiffTarget = {
  fromV: number
  toV: number
}

type GenerateLatexDiffContextValue = {
  openGenerateDiff: (target: GenerateLatexDiffTarget) => void
}

const GenerateLatexDiffContext = createContext<
  GenerateLatexDiffContextValue | undefined
>(undefined)

export function GenerateLatexDiffProvider({
  children,
}: {
  children: ReactNode
}) {
  const [target, setTarget] = useState<GenerateLatexDiffTarget | null>(null)
  const value = useMemo(
    () => ({ openGenerateDiff: setTarget }),
    []
  )
  return (
    <GenerateLatexDiffContext.Provider value={value}>
      {children}
      <GenerateLatexDiffModal target={target} onHide={() => setTarget(null)} />
    </GenerateLatexDiffContext.Provider>
  )
}

export function useGenerateLatexDiff() {
  const context = useContext(GenerateLatexDiffContext)
  if (!context) {
    throw new Error(
      'useGenerateLatexDiff is only available inside GenerateLatexDiffProvider'
    )
  }
  return context
}
