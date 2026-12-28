import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getJSON, postJSON } from '@/infrastructure/fetch-json'
import { OLModal, OLModalBody, OLModalFooter, OLModalHeader, OLModalTitle } from '@/shared/components/ol/ol-modal'
import OLButton from '@/shared/components/ol/ol-button'
import OLForm from '@/shared/components/ol/ol-form'
import OLFormGroup from '@/shared/components/ol/ol-form-group'
import OLFormLabel from '@/shared/components/ol/ol-form-label'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import { useHistoryContext } from '@/features/history/context/history-context'
import { useLayoutContext } from '@/shared/context/layout-context'
import { useRailContext } from '@/features/ide-react/context/rail-context'
import { loadLatexDiffOptions } from '@/shared/utils/latex-diff-options'

export type GenerateLatexDiffTarget = {
  fromV: number
  toV: number
}

type GenerateLatexDiffModalProps = {
  target: GenerateLatexDiffTarget | null
  onHide: () => void
}

type FilesResult = {
  ok: boolean
  files?: string[]
  error?: { message: string }
}
type JobResult = {
  ok: boolean
  job?: { id: string }
  error?: { message: string }
}

function GenerateLatexDiffModal({ target, onHide }: GenerateLatexDiffModalProps) {
  const { t } = useTranslation()
  const { projectId, selection } = useHistoryContext()
  const { view, restoreView } = useLayoutContext()
  const { openTab } = useRailContext()
  const [alias, setAlias] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const show = target != null

  useEffect(() => {
    if (target) {
      setAlias('')
      setError('')
      setBusy(false)
    }
  }, [target?.fromV, target?.toV])

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!target) return
    setBusy(true)
    setError('')
    try {
      const fromRef = `v${target.fromV}`
      const toRef = `v${target.toV}`
      const filesResult = await getJSON<FilesResult>(
        `/latexdiff-api/${projectId}/tex-files?source=history&rev=${encodeURIComponent(toRef)}`
      )
      if (!filesResult.ok) {
        throw new Error(
          filesResult.error?.message || '比較先の .tex ファイルを取得できませんでした。'
        )
      }
      const files = filesResult.files || []
      if (!files.length) {
        throw new Error('比較先に .tex ファイルがありません。')
      }
      const diffOptions = loadLatexDiffOptions(projectId)
      const selectedPath = selection.previouslySelectedPathname
      const mainFile =
        selectedPath && files.includes(selectedPath)
          ? selectedPath
          : files.includes('main.tex')
            ? 'main.tex'
            : files[0]
      const result = await postJSON<JobResult>(
        `/latexdiff-api/${projectId}/jobs`,
        {
          body: {
            source: 'history',
            fromRef,
            toRef,
            mainFile,
            engine: 'auto',
            name: alias,
            style: diffOptions.style,
            extraArgs: diffOptions.extraArgs,
          },
        }
      )
      if (!result.ok || !result.job?.id) {
        throw new Error(result.error?.message || '差分生成を開始できませんでした。')
      }
      sessionStorage.setItem(`/latexdiff-api/${projectId}`, result.job.id)
      setBusy(false)
      onHide()
      openTab('latexdiff')
      if (view === 'history') restoreView()
    } catch (err) {
      setBusy(false)
      setError(
        err instanceof Error ? err.message : '差分生成を開始できませんでした。'
      )
    }
  }

  return (
    <OLModal
      show={show}
      onHide={onHide}
      id="generate-latex-diff-modal"
    >
      <OLModalHeader>
        <OLModalTitle>{t('history_generate_latex_diff')}</OLModalTitle>
      </OLModalHeader>
      <OLForm onSubmit={submit}>
        <OLModalBody>
          {error && (
            <p className="text-danger small" role="alert">
              {error}
            </p>
          )}
          <OLFormGroup controlId="generate-latex-diff-name">
            <OLFormLabel>{t('history_latex_diff_result_name')}</OLFormLabel>
            <OLFormControl
              type="text"
              maxLength={120}
              value={alias}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setAlias(e.target.value)
              }
              placeholder={t('history_latex_diff_result_name_placeholder')}
            />
          </OLFormGroup>
        </OLModalBody>
        <OLModalFooter>
          <OLButton
            variant="secondary"
            disabled={busy}
            onClick={onHide}
          >
            {t('cancel')}
          </OLButton>
          <OLButton
            type="submit"
            variant="primary"
            disabled={busy}
            isLoading={busy}
            loadingLabel={t('generating')}
          >
            {t('generate')}
          </OLButton>
        </OLModalFooter>
      </OLForm>
    </OLModal>
  )
}

export default GenerateLatexDiffModal
