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

const title = 'LaTeX Diff 比較'

const DiffIcon: CustomRailTabIcon = ({ title, open }) => (
  <svg
    className="ide-rail-tab-link-icon"
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    role="img"
    aria-label={title}
    fill="none"
    stroke="currentColor"
    strokeWidth={open ? 2.2 : 1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 2.5H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5zM14 2.5v6h6" />
    <path d="M7.5 10h5m-2.5-2.5v5M9 17h6" />
  </svg>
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
