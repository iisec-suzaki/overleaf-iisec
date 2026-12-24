/**
 * Settings modal section for Source Color (issue #33).
 *
 * Controls:
 *  - enable/disable highlighting
 *  - explicit programming language or auto-detection
 *  - theme preset applied across all syntax categories
 *  - per-category palette edits applied immediately to existing code blocks
 */
import React, { useState } from 'react'
import Setting from '@/features/ide-settings/components/setting'
import {
  LANGUAGES,
  LANGUAGE_LABELS,
  SYNTAX_KINDS,
  THEMES,
  DEFAULT_SETTINGS,
  readSourceColorSettings,
  saveSourceColorSettings,
  themePalette,
} from '../util/source-color'

const KIND_LABELS: Record<string, string> = {
  keyword: '予約語・キーワード（紫）',
  type: 'データ型（青）',
  function: '関数名（黄土色）',
  literal: 'リテラル（オレンジ）',
  comment: 'コメント（緑）',
}

export default function SourceColorSettings() {
  const [settings, setSettings] = useState(readSourceColorSettings())

  const update = (next: typeof settings) => {
    const saved = saveSourceColorSettings(next)
    setSettings(saved)
  }

  return (
    <Setting
      controlId="source-color-settings"
      label="ソースコード配色（issue #33）"
      description="既存の verbatim／lstlisting ブロックを自動判定して構文要素ごとに色付けします。色・言語・テーマの変更は直ちに既存ブロックへ適用されます。"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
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
            style={{ marginTop: '4px' }}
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
            style={{ marginTop: '4px' }}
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
              <span style={{ minWidth: '190px' }}>
                {KIND_LABELS[kind]}
              </span>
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
              <span style={{ color: settings.palette[kind] }}>
                {settings.palette[kind]}
              </span>
            </div>
          ))}
        </div>

        <div style={{ fontSize: '11px', opacity: '0.7' }}>
          既存ブロックは自動で対象になります。lstlisting の
          <code>language=Python</code> 等の指定はグローバル設定より優先します。
        </div>
      </div>
    </Setting>
  )
}
