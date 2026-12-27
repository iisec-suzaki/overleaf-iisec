import { useCommandProvider } from '@/features/ide-react/hooks/use-command-provider'
import { useRailContext } from '@/features/ide-react/context/rail-context'

export default function LatexDiffMenuCommand() {
  const { openTab } = useRailContext()
  useCommandProvider(
    () => [
      {
        id: 'latexdiff',
        label: 'LaTeX Diff 比較',
        handler: () => openTab('latexdiff'),
      },
    ],
    [openTab]
  )
  return null
}
