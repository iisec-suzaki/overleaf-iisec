import { memo } from 'react'
import { HistoryProvider } from '@/features/history/context/history-context'
import { GenerateLatexDiffProvider } from '@/features/history/context/generate-latex-diff'
import withErrorBoundary from '@/infrastructure/error-boundary'
import { ErrorBoundaryFallback } from '@/shared/components/error-boundary-fallback'
import History from './history'

const HistoryRoot = () => (
  <HistoryProvider>
    <GenerateLatexDiffProvider>
      <History />
    </GenerateLatexDiffProvider>
  </HistoryProvider>
)

export default withErrorBoundary(memo(HistoryRoot), () => (
  <ErrorBoundaryFallback />
))
