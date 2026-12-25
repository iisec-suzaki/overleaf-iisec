/**
 * 左レールの「ソースコード配色」パネルです（issue #33）。
 *
 * - 言語（自動判定／明示）、配色テーマ、構文要素別の色を設定。
 * - 「既存ソースコードブロックに適用」ボタンで、現在開いている .tex の
 *   verbatim／lstlisting ブロックを listings＋escape の色コマンド形式へ書き換える。
 * - 書き換えは CodeMirrorBridge 経由の現在エディタへ dispatch し、通常の
 *   Yjs 同期で保存されます。
 */
import React, { useState } from 'react'
import RailPanelHeader from '@/features/ide-react/components/rail/rail-panel-header'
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
} from '../util/source-color'

const KIND_LABELS: Record<string, string> = {
  keyword: '予約語・キーワード（紫）',
  type: 'データ型（青）',
  function: '関数名（黄土色）',
  literal: 'リテラル（オレンジ）',
  comment: 'コメント（緑）',
}

export default function SourceColorPanel() {
  const [settings, setSettings] = useState(readSourceColorSettings())
  const [applyStatus, setApplyStatus] = useState('未適用')

  const update = (next: typeof settings) => {
    const saved = saveSourceColorSettings(next)
    setSettings(saved)
  }

  const applyToExistingBlocks = () => {
    if (!settings.enabled) {
      setApplyStatus('配色が無効です。有効にしてから適用してください。')
      return
    }
    const editor = getBridgedEditor()
    if (!editor) {
      setApplyStatus('現在開いている .tex エディタが見つかりません。')
      return
    }
    const source = editor.view.state.doc.toString()
    const result = rewriteTexSource(source, settings)
    if (result.transformedBlocks === 0) {
      setApplyStatus('現在の .tex に verbatim／lstlisting ブロックが見つかりません。')
      return
    }
    if (result.text === source) {
      setApplyStatus(
        '既存ブロックは既に色コマンド形式です。同じ設定での再適用は追加変更なし（コマンドは増えません）。'
      )
      return
    }
    editor.view.dispatch({
      changes: { from: 0, to: source.length, insert: result.text },
    })
    setApplyStatus(
      `既存 ${result.transformedBlocks} ブロックを適用しました。` +
      (result.preambleInserted
        ? ' プリアンブルに listings／xcolor／escapeinside 設定も追加しました。'
        : '')
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <RailPanelHeader title="ソースコード配色" />
      <div style={{ padding: '8px 12px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
        <div style={{ fontSize: '11px', opacity: 0.75 }}>
          既存の verbatim／lstlisting ブロックを TeX ソース側で書き換え、
          各構文要素に <code>\textcolor</code> コマンドを付与します。
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input
              id="source-color-enabled"
              type="checkbox"
              checked={settings.enabled}
              onChange={event =>
                update({ ...settings, enabled: event.target.checked })
              }
            />
            <label htmlFor="source-color-enabled">ソースコードの構文色付けを有効にする</label>
          </div>

          <div>
            <label htmlFor="source-color-language">プログラミング言語</label>
            <select
              id="source-color-language"
              value={settings.language}
              onChange={event =>
                update({ ...settings, language: event.target.value })
              }
              style={{ marginTop: '4px', width: '100%' }}
            >
              <option value="auto">自動判定（lstlisting の language=… を優先）</option>
              {LANGUAGES.map(language => (
                <option key={language} value={language}>
                  {LANGUAGE_LABELS[language]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="source-color-theme">配色テーマ（一括適用）</label>
            <select
              id="source-color-theme"
              value={settings.theme}
              onChange={event => {
                const themeId = event.target.value
                update({
                  ...settings,
                  theme: themeId,
                  palette: themePalette(themeId),
                })
              }}
              style={{ marginTop: '4px', width: '100%' }}
            >
              {THEMES.map(theme => (
                <option key={theme.id} value={theme.id}>
                  {theme.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div>構文要素ごとの配色</div>
            {SYNTAX_KINDS.map(kind => (
              <div key={kind} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ flex: 1 }}>{KIND_LABELS[kind]}</span>
                <input
                  type="color"
                  value={settings.palette[kind]}
                  onChange={event =>
                    update({
                      ...settings,
                      palette: { ...settings.palette, [kind]: event.target.value },
                    })
                  }
                  aria-label={`${kind} の色`}
                />
                <span style={{ fontSize: '11px', color: settings.palette[kind] }}>
                  {settings.palette[kind]}
                </span>
              </div>
            ))}
          </div>

          <div style={{ fontSize: '11px', opacity: 0.7 }}>
            verbatim は listings に変換されます。lstlisting の
            <code>language=Python</code> 等の指定はグローバル設定より優先します。
          </div>

          <div>
            <button type="button" onClick={applyToExistingBlocks}>
              既存ソースコードブロックに適用（現在の .tex を書き換える）
            </button>
            <div style={{ fontSize: '11px', opacity: 0.7, marginTop: '4px' }}>
              {applyStatus}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
