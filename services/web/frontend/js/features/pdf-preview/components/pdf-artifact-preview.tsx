import { Suspense, useState } from 'react'
import { noop } from 'lodash'
import classNames from 'classnames'
import {
  DetachCompileContext,
  useDetachCompileContext,
} from '@/shared/context/detach-compile-context'
import type { PdfArtifact } from '@/features/ide-react/context/pdf-artifact-context'
import OLButton from '@/shared/components/ol/ol-button'
import OLButtonToolbar from '@/shared/components/ol/ol-button-toolbar'
import { FullSizeLoadingSpinner } from '@/shared/components/loading-spinner'
import {
  PdfPreviewProvider,
  usePdfPreviewContext,
} from './pdf-preview-provider'
import PdfHybridDownloadButton from './pdf-hybrid-download-button'
import PdfViewer from './pdf-viewer'

function ArtifactViewer() {
  const { loadingError } = usePdfPreviewContext()
  const { error } = useDetachCompileContext()
  if (loadingError || error) {
    return (
      <div className="alert alert-warning m-3" role="alert">
        PDF を読み込めませんでした。保存期限が過ぎた場合は再生成してください。
      </div>
    )
  }
  return (
    <Suspense fallback={<FullSizeLoadingSpinner delay={500} />}>
      <div className="pdf-viewer">
        <PdfViewer />
      </div>
    </Suspense>
  )
}

export default function PdfArtifactPreview({
  artifact,
  onClose,
}: {
  artifact: PdfArtifact
  onClose: () => void
}) {
  const compile = useDetachCompileContext()
  const [error, setError] = useState<string>()
  // Keep the editor's compile result, errors and SyncTeX position intact.
  const preview = {
    ...compile,
    pdfViewer: 'pdfjs',
    pdfUrl: artifact.url,
    pdfDownloadUrl: artifact.url,
    pdfFile: undefined,
    position: undefined,
    highlights: undefined,
    showLogs: false,
    error,
    setError,
    setPosition: noop,
    firstRenderDone: noop,
  }
  return (
    <DetachCompileContext.Provider value={preview}>
      <div
        className={classNames('pdf full-size', {
          'pdf-dark-mode':
            compile.darkModePdf && compile.activeOverallTheme === 'dark',
        })}
      >
        <PdfPreviewProvider>
          <OLButtonToolbar
            className="toolbar toolbar-pdf toolbar-pdf-hybrid"
            aria-label={artifact.title}
          >
            <div className="toolbar-pdf-left ps-2">
              <OLButton variant="secondary" size="sm" onClick={onClose}>
                原稿に戻る
              </OLButton>
              <span
                className="small text-nowrap"
                style={{ color: 'var(--toolbar-btn-color)' }}
                title={artifact.title}
              >
                差分 PDF
              </span>
              <PdfHybridDownloadButton />
            </div>
            <div className="toolbar-pdf-right">
              <div className="toolbar-pdf-controls" id="toolbar-pdf-controls" />
            </div>
          </OLButtonToolbar>
          <ArtifactViewer />
        </PdfPreviewProvider>
      </div>
    </DetachCompileContext.Provider>
  )
}
