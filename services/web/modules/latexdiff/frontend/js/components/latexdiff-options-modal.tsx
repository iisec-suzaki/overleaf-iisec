import { useEffect, useState } from 'react'
import {
  OLModal,
  OLModalBody,
  OLModalFooter,
  OLModalHeader,
  OLModalTitle,
} from '@/shared/components/ol/ol-modal'
import OLButton from '@/shared/components/ol/ol-button'
import OLForm from '@/shared/components/ol/ol-form'
import OLFormGroup from '@/shared/components/ol/ol-form-group'
import OLFormLabel from '@/shared/components/ol/ol-form-label'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import {
  LATEXDIFF_STYLE_OPTIONS,
  type LatexDiffOptions,
  DEFAULT_LATEXDIFF_OPTIONS,
} from '@/shared/utils/latex-diff-options'

type LatexDiffOptionsModalProps = {
  show: boolean
  options: LatexDiffOptions
  onHide: () => void
  onSave: (options: LatexDiffOptions) => void
}

export default function LatexDiffOptionsModal({
  show,
  options,
  onHide,
  onSave,
}: LatexDiffOptionsModalProps) {
  const [style, setStyle] = useState(options.style)
  const [extraArgs, setExtraArgs] = useState(options.extraArgs)

  useEffect(() => {
    if (show) {
      setStyle(options.style)
      setExtraArgs(options.extraArgs)
    }
  }, [show, options.style, options.extraArgs])

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onSave({ style, extraArgs: extraArgs.trim() })
    onHide()
  }

  function resetDefaults() {
    setStyle(DEFAULT_LATEXDIFF_OPTIONS.style)
    setExtraArgs(DEFAULT_LATEXDIFF_OPTIONS.extraArgs)
  }

  return (
    <OLModal show={show} onHide={onHide} id="latexdiff-options-modal">
      <OLModalHeader>
        <OLModalTitle>LaTeX Diff の表示スタイル・引数</OLModalTitle>
      </OLModalHeader>
      <OLForm onSubmit={submit}>
        <OLModalBody>
          <OLFormGroup controlId="latexdiff-markup-style">
            <OLFormLabel>表示スタイル（latexdiff --type）</OLFormLabel>
            <select
              className="form-select mt-1"
              value={style}
              onChange={e => setStyle(e.target.value)}
            >
              {LATEXDIFF_STYLE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.value})
                </option>
              ))}
            </select>
          </OLFormGroup>
          <OLFormGroup
            controlId="latexdiff-extra-args"
            className="mt-3"
          >
            <OLFormLabel>追加の latexdiff 引数（任意）</OLFormLabel>
            <OLFormControl
              type="text"
              maxLength={400}
              placeholder="例: --math-markup=off --no-del"
              value={extraArgs}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setExtraArgs(e.target.value)
              }
            />
            <p className="latexdiff-meta small mt-2 mb-0">
              使用可: --type=STYLE / --math-markup=off|whole|coarse|fine /
              --graphics-markup=none|new-only|both /
              --floattype=FLOATSAFE|TRADITIONALSAFE|IDENTICAL /
              --no-del / --no-label / --no-links /
              --allow-spaces / --disable-citation-markup / --disable-auto-mbox
            </p>
            <p className="latexdiff-meta small mt-1 mb-0">
              入れ子の <code>{'\\fbox{\\parbox{...}{...}}'}</code> は生成前に
              <code>minipage</code> へ変換し、1 つの枠のまま削除（赤）と追加（青）を
              表示します。追加引数はスタイル選択より後に適用され、
              <code>--type=...</code> を書くと選択を上書きします。
            </p>
          </OLFormGroup>
        </OLModalBody>
        <OLModalFooter>
          <OLButton
            variant="secondary"
            type="button"
            onClick={resetDefaults}
          >
            既定に戻す
          </OLButton>
          <OLButton variant="secondary" type="button" onClick={onHide}>
            キャンセル
          </OLButton>
          <OLButton variant="primary" type="submit">
            保存
          </OLButton>
        </OLModalFooter>
      </OLForm>
    </OLModal>
  )
}
