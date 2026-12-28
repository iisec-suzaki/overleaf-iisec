import { useContext } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { PdfArtifactContext } from '@/features/ide-react/context/pdf-artifact-context'
import RailPanelHeader from '@/features/ide-react/components/rail/rail-panel-header'
import type {
  CustomRailTabIcon,
  RailElement,
} from '@/features/ide-react/util/rail-types'
import LatexDiffPanel from './latexdiff-panel'
import '../../stylesheets/latexdiff.scss'
import LatexDiffIcon from '@/shared/components/latex-diff-icon'

const title = 'LaTeX Diff 比較'

const DiffIcon: CustomRailTabIcon = ({ title, open }) => (
  <LatexDiffIcon
    className="ide-rail-tab-link-icon"
    title={title}
    open={open}
    size="1em"
  />
)

function LatexDiffRail() {
  const { projectId } = useProjectContext()
  const onPreview = useContext(PdfArtifactContext)
  return (
    <div className="latexdiff-rail">
      <RailPanelHeader title={title} />
      <div className="latexdiff-rail-body">
        <LatexDiffPanel projectId={projectId} onPreview={onPreview} />
      </div>
    </div>
  )
}

export default {
  key: 'latexdiff',
  title,
  icon: DiffIcon,
  component: <LatexDiffRail />,
} satisfies RailElement
