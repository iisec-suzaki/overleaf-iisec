import { renderInReactLayout } from '@/react'
import '@/utils/webpack-public-path'
import '@/infrastructure/error-reporter'
import '@/i18n'
import getMeta from '@/utils/meta'
import LatexDiffPanel from '../../components/latexdiff-panel'

const projectId = String(getMeta('ol-latexDiffProjectId') || '')

renderInReactLayout('latexdiff-root', () => (
  <div style={{ maxWidth: 760, padding: '24px 16px' }}>
    <h1>LaTeX Diff 比較</h1>
    <LatexDiffPanel projectId={projectId} />
  </div>
))
