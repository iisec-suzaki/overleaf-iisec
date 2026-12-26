/**
 * 左レールの「ソースコード配色」パネルです（issue #33）。
 *
 * - 言語（自動判定／明示）、配色テーマ、構文要素別の色を設定。
 * - 「既存ソースコードブロックに適用」ボタンで、現在開いている .tex の
 *   verbatim／lstlisting ブロックを listings＋escape の色コマンド形式へ書き換える。
 * - 書き換えは CodeMirrorBridge 経由の現在エディタへ dispatch し、通常の
 *   Yjs 同期で保存されます。再適用は冪等（コマンドが増えない）。
 */
import React, { useState } from 'react'
import RailPanelHeader from '@/features/ide-react/components/rail/rail-panel-header'
import OLButton from '@/shared/components/ol/ol-button'
import OLFormSelect from '@/shared/components/ol/ol-form-select'
import { getBridgedEditor } from '../../../../local-llm-translation/frontend/js/CodeMirrorBridge'
import {
  LANGUAGES,
  LANGUAGE_LABELS,
  SYNTAX_KINDS,
  THEMES,
  readSourceColorSettings,
  saveSourceColorSettings,
  themePalette,
  rewriteTexSource,
  removeSourceColor,
} from '../util/source-color'
import '../../stylesheets/source-color.scss'

const KIND_LABELS: Record<SyntaxKind, string> = {
  keyword: '予約語・キーワード',
  type: '型名',
  function: '関数定義・呼び出し',
  string: '文字列・正規表現',
  number: '数値',
  constant: '真偽値・定数',
  comment: 'コメント',
}

const PREVIEW_TOKENS: Array<[SyntaxKind, string]> = [
  ['keyword', 'const'],
  ['type', 'int'],
  ['function', 'main()'],
  ['string', '"Hello"'],
  ['number', '100'],
  ['constant', 'true'],
  ['comment', '// comment'],
]

type Status = { text: string; kind: 'idle' | 'success' | 'error' }

export default function SourceColorPanel() {
  const [settings, setSettings] = useState(readSourceColorSettings())
  const [status, setStatus] = useState<Status>({ text: '未適用', kind: 'idle' })

  const update = (next: typeof settings) => {
    const saved = saveSourceColorSettings(next)
    setSettings(saved)
  }

  const applyToExistingBlocks = () => {
    if (!settings.enabled) {
      setStatus({ text: '配色が無効です。有効にしてから適用してください。', kind: 'error' })
      return
    }
    const editor = getBridgedEditor()
    if (!editor) {
      setStatus({ text: '現在開いている .tex エディタが見つかりません。', kind: 'error' })
      return
    }
    const source = editor.view.state.doc.toString()
    const result = rewriteTexSource(source, settings)
    if (result.transformedBlocks === 0) {
      setStatus({
        text: '現在の .tex に verbatim／lstlisting ブロックが見つかりません。',
        kind: 'error',
      })
      return
    }
    if (result.text === source) {
      setStatus({
        text: '既存ブロックは既に色コマンド形式です。同じ設定での再適用は追加変更なし（コマンドは増えません）。',
        kind: 'idle',
      })
      return
    }
    editor.view.dispatch({
      changes: { from: 0, to: source.length, insert: result.text },
    })
    setStatus({
      text:
        `既存 ${result.transformedBlocks} ブロックを適用しました。` +
        (result.preambleInserted
          ? ' プリアンブルに不足していた listings／xcolor／lstset 設定を追加しました。'
          : ''),
      kind: 'success',
    })
  }

  const removeColors = () => {
    const editor = getBridgedEditor()
    if (!editor) {
      setStatus({ text: '現在開いている .tex エディタが見つかりません。', kind: 'error' })
      return
    }
    const source = editor.view.state.doc.toString()
    const result = removeSourceColor(source)
    if (result.removedBlocks === 0 && !result.preambleRemoved) {
      setStatus({
        text: '消せる色コマンド／追加プリアンブルが見つかりません。',
        kind: 'idle',
      })
      return
    }
    if (result.text === source) {
      setStatus({ text: '既に追加分はありません（変更なし）。', kind: 'idle' })
      return
    }
    editor.view.dispatch({
      changes: { from: 0, to: source.length, insert: result.text },
    })
    setStatus({
      text:
        `色を消しました（${result.removedBlocks} ブロックの色コマンドを削除` +
        (result.preambleRemoved ? '、追加 lstset 設定を削除（\\usepackage は保持）' : '') +
        '）。',
      kind: 'success',
    })
  }

  return (
    <div className="source-color-panel">
      <RailPanelHeader title="ソースコード配色" />
      <div className="source-color-body">
        <div className="source-color-intro">
          既存の verbatim／lstlisting ブロックを書き換え、各構文要素へ
          <code>\textcolor</code> コマンドを付与します（PDF でも色付け）。
        </div>

        <div className="source-color-card">
          <div className="source-color-toggle-row">
            <input
              id="source-color-enabled"
              type="checkbox"
              checked={settings.enabled}
              onChange={event =>
                update({ ...settings, enabled: event.target.checked })
              }
            />
            <label
              className="source-color-toggle-label"
              htmlFor="source-color-enabled"
            >
              構文色付けを有効にする
            </label>
          </div>

          <div>
            <label className="source-color-field-label" htmlFor="source-color-language">
              プログラミング言語
            </label>
            <OLFormSelect
              id="source-color-language"
              className="source-color-select"
              value={settings.language}
              onChange={event =>
                update({ ...settings, language: event.target.value })
              }
              size="sm"
            >
              <option value="auto">自動判定（lstlisting の language=… を優先）</option>
              {LANGUAGES.map(language => (
                <option key={language} value={language}>
                  {LANGUAGE_LABELS[language]}
                </option>
              ))}
            </OLFormSelect>
          </div>

          <div>
            <label className="source-color-field-label" htmlFor="source-color-theme">
              配色テーマ（一括適用）
            </label>
            <OLFormSelect
              id="source-color-theme"
              className="source-color-select"
              value={settings.theme}
              onChange={event => {
                const themeId = event.target.value
                update({
                  ...settings,
                  theme: themeId,
                  palette: themePalette(themeId),
                })
              }}
              size="sm"
            >
              {THEMES.map(theme => (
                <option key={theme.id} value={theme.id}>
                  {theme.label}
                </option>
              ))}
            </OLFormSelect>
          </div>
        </div>

        <div className="source-color-card">
          <h5 className="source-color-section-title">構文要素ごとの配色</h5>

          <div className="source-color-preview" aria-label="配色プレビュー">
            {PREVIEW_TOKENS.map(([kind, token]) => (
              <span
                key={kind}
                className="source-color-preview-token"
                style={{ color: settings.palette[kind] }}
              >
                {token}
              </span>
            ))}
          </div>

          <div className="source-color-color-list">
            {SYNTAX_KINDS.map(kind => (
              <div key={kind} className="source-color-color-row">
                <span className="source-color-color-label">{KIND_LABELS[kind]}</span>
                <input
                  type="color"
                  className="source-color-color-input"
                  value={settings.palette[kind]}
                  onChange={event =>
                    update({
                      ...settings,
                      palette: { ...settings.palette, [kind]: event.target.value },
                    })
                  }
                  aria-label={`${KIND_LABELS[kind]} の色`}
                />
                <span className="source-color-color-hex">{settings.palette[kind]}</span>
              </div>
            ))}
          </div>

          <div className="source-color-note">
            verbatim は listings に変換されます。lstlisting の
            <code>language=Python</code> 等の指定はグローバル設定より優先します。
          </div>
        </div>

        <div className="source-color-card">
          <h5 className="source-color-section-title">既存ソースコードブロックへの適用</h5>
          <div className="source-color-actions">
            <OLButton
              variant="primary"
              size="sm"
              className="source-color-action-button"
              disabled={!settings.enabled}
              onClick={applyToExistingBlocks}
            >
              既存ブロックに適用
            </OLButton>
            <OLButton
              variant="secondary"
              size="sm"
              className="source-color-action-button"
              onClick={removeColors}
            >
              色を消す（追加分を削除）
            </OLButton>
          </div>
          <div className="source-color-note">
            適用は現在の .tex を書き換えます。色を消すと色コマンドと追加 lstset 設定を削除して元環境へ戻します。\usepackage は不足時に追加し、その後は保持します。
          </div>
          <div className={`source-color-status is-${status.kind}`}>
            {status.text}
          </div>
        </div>
      </div>
    </div>
  )
}
