/**
 * 左レール「SVG Preview」パネルです（issue #21 Phase 1）。
 *
 * 動作:
 *   - 編集中ファイルが .svg のとき、その内容（エディターの最新バッファ）を
 *     自動で sanitize し、プレビューを約 0.5 秒以内に描画します（読み取り専用）。
 *   - 編集・保存は Overleaf 本体のテキストエディターで行います（通常編集と同じ
 *     経路で自動同期）。スコープの「保存前差分」「明示保存」は本フェーズ対象外。
 *   - 安全性のため二段構えです。DOMPurify（script・イベント属性除去）に加え、
 *     外部 URL 参照の除去と sandbox + CSP（default-src 'none'）付き iframe で
 *     描画し、プロジェクト外への通信やスクリプト実行を不可とします。
 *
 * 仕組み:
 *   - ファイルパス: EditorOpenDocContext と FileTreePathContext（AI Assistant
 *     の自動参照と同じ取得方法。レールはこのプロバイダー配下にあります）。
 *   - 本文: local-llm-translation モジュールの CodeMirrorBridge 経由で現在の
 *     エディターを参照します。ライブのバッファは view.state 側です。
 *   - 更新契機: 0.5 秒ポーリング + CodeMirror DOM の input イベント。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import RailPanelHeader from '@/features/ide-react/components/rail/rail-panel-header'
import { EditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { FileTreePathContext } from '@/features/file-tree/contexts/file-tree-path'
import {
  getBridgedEditor,
  subscribeBridgedEditor,
} from '../../../../local-llm-translation/frontend/js/CodeMirrorBridge'
import { buildPreviewSrcdoc, isSvgPath, stripExternalReferences } from '../util/svg-preview'

/** DOMPurify で許す SVG 機能（script 系は profile 既定で除去されます）。 */
const PURIFY_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  // <use> は自己参照 (#id) のみ許し、外部参照は stripExternalReferences で除去します。
  ADD_TAGS: ['use'],
  FORBID_ATTR: ['onbegin', 'onend', 'onrepeat', 'onload', 'onmouseover', 'onclick'],
}

/** 生 SVG → レール描画用の安全化済み SVG 文字列。 */
export function sanitizeSvg(text: string): string {
  const purified = DOMPurify.sanitize(text, PURIFY_CONFIG) as unknown as string
  return stripExternalReferences(purified)
}

export default function SvgPreviewPanel() {
  const openDoc = React.useContext(EditorOpenDocContext)
  const filePathContext = React.useContext(FileTreePathContext)

  // pathInFolder は context 提供時だけ使えます（未提供なら対象なし扱い）。
  const currentPath =
    openDoc?.currentDocumentId && filePathContext
      ? filePathContext.pathInFolder(String(openDoc.currentDocumentId)) || ''
      : ''

  const [srcdoc, setSrcdoc] = useState<string | null>(null)
  const [status, setStatus] = useState('SVG ファイルを開くと、ここにプレビューが表示されます')
  const lastTextRef = useRef<string | null>(null)
  const lastPathRef = useRef<string>('')

  // 編集中バッファを読み、内容が変わっていればプレビューを再生成します。
  const refresh = useCallback(() => {
    if (!isSvgPath(currentPath)) {
      // SVG 以外のファイルに切り替わったときだけ状態を戻します。
      if (lastPathRef.current && lastPathRef.current !== currentPath) {
        lastPathRef.current = ''
        lastTextRef.current = null
        setSrcdoc(null)
        setStatus('SVG ファイルを開くと、ここにプレビューが表示されます')
      }
      return
    }
    const editor = getBridgedEditor()
    if (!editor) {
      return
    }
    // state は React レンダリング時点のスナップショットで、入力では更新されない。
    // 常に最新のバッファは view.state 側にあるため、そちらを読む（issue #21 検証指摘）。
    const text = editor.view.state.doc.toString()
    if (lastPathRef.current === currentPath && lastTextRef.current === text) {
      return
    }
    lastPathRef.current = currentPath
    lastTextRef.current = text
    if (!text.trimStart().startsWith('<')) {
      setStatus('SVG（XML）として読み取れませんでした')
      setSrcdoc(null)
      return
    }
    try {
      setSrcdoc(buildPreviewSrcdoc(sanitizeSvg(text)))
      setStatus('')
    } catch {
      setStatus('プレビュー生成に失敗しました')
      setSrcdoc(null)
    }
  }, [currentPath])

  useEffect(() => {
    // エディター切り替えの購読に加え、入出力の両方に追随できるよう軽くポーリングします。
    const unsubscribe = subscribeBridgedEditor(() => {
      lastTextRef.current = null
      refresh()
    })
    const timer = window.setInterval(refresh, 500)
    // CodeMirror（contenteditable）への直接入力を即時捕捉します。
    let dom: HTMLElement | null = null
    let attached: ReturnType<typeof setInterval> | null = null
    const onInput = () => {
      // CodeMirror のトランザクション確定直後に読めるよう少し遅らせます。
      window.setTimeout(refresh, 30)
    }
    const attachInput = () => {
      const editor = getBridgedEditor()
      if (!editor || editor.view.dom === dom) {
        return
      }
      if (dom) {
        dom.removeEventListener('input', onInput)
      }
      dom = editor.view.dom
      dom.addEventListener('input', onInput)
    }
    attachInput()
    attached = window.setInterval(attachInput, 1000)
    refresh()
    return () => {
      unsubscribe()
      window.clearInterval(timer)
      if (attached) {
        window.clearInterval(attached)
      }
      if (dom) {
        dom.removeEventListener('input', onInput)
      }
    }
  }, [refresh])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <RailPanelHeader title="SVG Preview" />
      <div style={{ fontSize: 11, opacity: 0.75, padding: '4px 12px' }}>
        {isSvgPath(currentPath) && srcdoc
          ? `${currentPath}（編集中の内容に追従・読み取り専用）`
          : status}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {srcdoc ? (
          <iframe
            title="SVG プレビュー"
            // sandbox 属性のみ（allow-scripts 無し）＝スクリプト実行・外部通信とも不可。
            sandbox=""
            srcDoc={srcdoc}
            style={{ flex: 1, width: '100%', border: 'none', background: '#fff', minHeight: 0 }}
          />
        ) : (
          <p style={{ padding: '0 12px', opacity: 0.7 }}>{status}</p>
        )}
      </div>
    </div>
  )
}
