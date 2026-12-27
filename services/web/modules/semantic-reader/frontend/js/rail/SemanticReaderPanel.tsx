import OLButton from '@/shared/components/ol/ol-button'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import MaterialIcon from '@/shared/components/material-icon'
import '../../stylesheets/semantic-reader.scss'
import { useRailContext } from '@/features/ide-react/context/rail-context'
import { useActivePdf } from '@/features/pdf-preview/util/active-pdf'
import {
  bookmarks,
  highlightPage,
  readPdf,
  type Bookmark,
  type SkimItem,
} from './pdf-reader'
import { pdfCitationKey } from '../extensions/citations'
import { showCitation } from '../extensions/citation-tooltip'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import RailPanelHeader from '@/features/ide-react/components/rail/rail-panel-header'
import { EditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { FileTreePathContext } from '@/features/file-tree/contexts/file-tree-path'
import getMeta from '@/utils/meta'
import { getJSON, postJSON } from '@/infrastructure/fetch-json'
import { getBridgedEditor } from '../../../../local-llm-translation/frontend/js/CodeMirrorBridge'

const api = `/semantic-reader-api/${getMeta('ol-project_id')}`

type TocItem = { file: string; line: number; level: string; title: string }

const LABEL_COLORS: Record<string, [number, number, number]> = {
  goal: [246, 195, 0],
  method: [76, 142, 247],
  result: [78, 167, 102],
}
const LABEL_TEXT: Record<string, string> = {
  goal: '目的',
  method: '手法',
  result: '結果',
}

function rgba(label: string, alpha: number): string {
  const c = LABEL_COLORS[label] || [200, 200, 200]
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`
}

export default function SemanticReaderPanel() {
  const [showHelp, setShowHelp] = useState(false)
  const { selectedTab, isOpen } = useRailContext()
  const reading = isOpen && selectedTab === 'semantic-reader'
  const { pdf, wrapper } = useActivePdf()
  const [outline, setOutline] = useState<Bookmark[]>([])
  const [context, setContext] = useState('')
  const selectedPdf = useRef<{ term: string; context: string } | null>(null)
  const openDoc = React.useContext(EditorOpenDocContext)
  const filePathContext = React.useContext(FileTreePathContext)
  const currentPath =
    openDoc?.currentDocumentId && filePathContext
      ? filePathContext.pathInFolder(String(openDoc.currentDocumentId)) || ''
      : ''

  // ── 2. オンデマンド定義 ──
  const [term, setTerm] = useState('')
  const [definition, setDefinition] = useState('')
  const [defineBusy, setDefineBusy] = useState(false)
  const [defineErr, setDefineErr] = useState('')

  useEffect(() => {
    selectedPdf.current = null
    if (!reading || !wrapper || !pdf) return
    function rememberSelection() {
      const selection = window.getSelection()
      if (selection?.anchorNode?.parentElement?.closest('.cm-content')) {
        selectedPdf.current = null
        return
      }
      const layer = selection?.anchorNode?.parentElement?.closest('.textLayer')
      if (
        !layer ||
        !wrapper?.container.contains(layer) ||
        !selection?.rangeCount
      )
        return
      const text = selection.toString().trim()
      if (!text) return
      const range = selection.getRangeAt(0).cloneRange()
      range.selectNodeContents(layer)
      range.setEnd(
        selection.getRangeAt(0).startContainer,
        selection.getRangeAt(0).startOffset
      )
      const start = range.toString().length
      selectedPdf.current = {
        term: text.slice(0, 160),
        context: (layer.textContent || '').slice(
          Math.max(0, start - 900),
          start + 1100
        ),
      }
    }
    function onClick(event: MouseEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return
      const link = event.target.closest('.annotationLayer a')
      const href = link?.getAttribute('href') || ''
      const key = pdfCitationKey(href)
      if (!key || !wrapper) return
      event.preventDefault()
      event.stopPropagation()
      showCitation([key], event, () => {
        wrapper.viewer.linkService.setHash(href.slice(1))
      })
    }
    rememberSelection()
    document.addEventListener('selectionchange', rememberSelection)
    wrapper.container.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('selectionchange', rememberSelection)
      wrapper.container.removeEventListener('click', onClick, true)
    }
  }, [pdf, wrapper, reading])

  const takeSelection = useCallback(() => {
    setDefineErr('')
    setDefinition('')
    if (selectedPdf.current) {
      setTerm(selectedPdf.current.term)
      setContext(selectedPdf.current.context)
      selectedPdf.current = null
      return
    }
    const ed = getBridgedEditor()
    if (!ed || ed.view.state.selection.main.empty) {
      setDefineErr('PDF またはエディタで用語を選択してください')
      return
    }
    const sel = ed.view.state.selection.main
    const text = ed.view.state.sliceDoc(sel.from, sel.to).trim()
    if (text) {
      setTerm(text.slice(0, 160))
      setContext(
        ed.view.state.sliceDoc(
          Math.max(0, sel.from - 900),
          Math.min(ed.view.state.doc.length, sel.from + 1100)
        )
      )
    }
  }, [])

  // オンデマンド定義（選択語を入力欄へ反映してから実行）。
  const runDefine = async () => {
    const t = term.trim()
    if (!t) {
      setDefineErr(
        '定義したい語を入力するか、PDF またはエディタで選択してください'
      )
      return
    }
    setDefineBusy(true)
    setDefineErr('')
    setDefinition('')
    try {
      const d = await postJSON<{
        ok: boolean
        definition?: string
        message?: string
      }>(`${api}/define`, {
        body: { term: t, context },
      })
      if (d?.ok) {
        setDefinition(d.definition || '')
      } else {
        setDefineErr(d?.message || '定義を取得できませんでした')
      }
    } catch {
      setDefineErr('定義を取得できませんでした')
    } finally {
      setDefineBusy(false)
    }
  }

  // ── 3. スキミングハイライト ──
  const [skimItems, setSkimItems] = useState<SkimItem[]>([])
  const [skimBusy, setSkimBusy] = useState(false)
  const [skimErr, setSkimErr] = useState('')
  const [labelsOn, setLabelsOn] = useState<Record<string, boolean>>({
    goal: true,
    method: true,
    result: true,
  })
  const [opacity, setOpacity] = useState(0.3)
  const [overlayOn, setOverlayOn] = useState(true)

  const job = useRef<AbortController | null>(null)
  useEffect(() => {
    setSkimItems([])
    setSkimErr('')
    setSkimBusy(false)
    return () => job.current?.abort()
  }, [pdf])

  const runSkim = async () => {
    if (!pdf) return
    const controller = new AbortController()
    job.current = controller
    const { signal } = controller
    setSkimBusy(true)
    setSkimErr('')
    setSkimItems([])
    try {
      const text = await readPdf(pdf, signal)
      const d = await postJSON<{
        ok: boolean
        items?: SkimItem[]
        message?: string
      }>(`${api}/skim`, { body: { text }, signal })
      if (signal.aborted) return
      if (d?.ok) {
        setSkimItems(d.items || [])
        if ((d.items || []).length === 0)
          setSkimErr('該当するハイライトが抽出されませんでした')
      } else {
        setSkimErr(d?.message || '抽出に失敗しました')
      }
    } catch {
      if (!signal.aborted) setSkimErr('抽出に失敗しました')
    } finally {
      if (!signal.aborted) setSkimBusy(false)
    }
  }

  useEffect(() => {
    const targets = skimItems.filter(item => labelsOn[item.label])
    if (!reading || !overlayOn || !wrapper || !targets.length) return
    const cleanups = new Map<Element, () => void>()
    const paint = () => {
      for (const [layer, clear] of cleanups) {
        if (!layer.isConnected) {
          clear()
          cleanups.delete(layer)
        }
      }
      for (const layer of wrapper.container.querySelectorAll('.textLayer')) {
        if (!cleanups.has(layer) && layer.querySelector('span')) {
          cleanups.set(
            layer,
            highlightPage(layer, targets, label => rgba(label, opacity))
          )
        }
      }
    }
    paint()
    wrapper.eventBus.on('textlayerrendered', paint)
    return () => {
      wrapper.eventBus.off('textlayerrendered', paint)
      cleanups.forEach(clear => clear())
    }
  }, [wrapper, pdf, skimItems, labelsOn, opacity, overlayOn, reading])

  // ── 4. 目次（TOC） ──
  const [toc, setToc] = useState<TocItem[]>([])
  const [tocErr, setTocErr] = useState('')
  const [jumpNote, setJumpNote] = useState('')

  useEffect(() => {
    if (!reading) return
    let stale = false
    setToc([])
    setOutline([])
    setJumpNote('')
    setTocErr('')
    async function loadToc() {
      const items = pdf
        ? bookmarks(await pdf.getOutline().catch(() => null))
        : []
      if (stale) return
      if (items.some(item => item.dest)) {
        setOutline(items)
        return
      }
      const data = await getJSON<{ toc: TocItem[] }>(`${api}/toc`)
      if (!stale) setToc(data.toc)
    }
    loadToc().catch(() => {
      if (!stale) setTocErr('目次の取得に失敗しました')
    })
    return () => {
      stale = true
    }
  }, [pdf, reading])

  const jumpTo = (item: TocItem) => {
    const ed = getBridgedEditor()
    if (!ed) {
      setJumpNote('エディターが見つかりません（ソースを開いてください）')
      return
    }
    if (currentPath !== item.file) {
      setJumpNote(
        `${item.file} の ${item.line} 行（別ファイル。開くと移動できます）`
      )
      return
    }
    const doc = ed.view.state.doc
    const line = doc.line(Math.min(item.line, doc.lines))
    ed.view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true })
    ed.view.focus()
    setJumpNote('')
  }

  const headings = outline.length
    ? outline.map(({ title, depth, dest }) => ({
        title,
        depth,
        hint: title,
        disabled: !dest,
        jump: () => {
          setJumpNote('')
          if (dest)
            void wrapper?.viewer.linkService
              .goToDestination(dest)
              .catch(() => setJumpNote('PDF の移動先が見つかりません'))
        },
      }))
    : toc.map(item => ({
        title: item.title,
        depth: ['chapter', 'section', 'subsection', 'subsubsection'].indexOf(
          item.level
        ),
        hint: `${item.file}:${item.line}`,
        disabled: false,
        jump: () => jumpTo(item),
      }))
  const rootDepth =
    outline.length || toc.some(item => item.level === 'chapter') ? 0 : 1

  return (
    <div className="semantic-reader">
      <RailPanelHeader
        title="Semantic Reader"
        actions={
          <OLIconButton
            icon="help"
            unfilled
            size="sm"
            variant="ghost"
            className="rail-panel-header-button-subdued"
            accessibilityLabel="使い方"
            aria-expanded={showHelp}
            onClick={() => setShowHelp(!showHelp)}
          />
        }
      />
      <div className="semantic-reader-body">
        {showHelp && (
          <section className="semantic-reader-help">
            <strong>引用カード</strong>
            PDF の引用番号をクリックするか、ソースの{' '}
            <code>\cite&#123;…&#125;</code> にマウスを重ねると、書誌情報と「AI
            要約」が表示されます。
            <strong>用語の定義</strong>
            PDF
            またはソースで語を選び「選択を反映」を押すと、前後の文も使って説明します。
          </section>
        )}
        <section>
          <div className="semantic-reader-row">
            <h5>
              <MaterialIcon type="book_5" unfilled />
              用語の定義
            </h5>
            <OLButton
              size="sm"
              variant="ghost"
              onClick={takeSelection}
              disabled={defineBusy}
            >
              選択を反映
            </OLButton>
          </div>
          <form
            className="semantic-reader-row"
            onSubmit={event => {
              event.preventDefault()
              if (!defineBusy) void runDefine()
            }}
          >
            <OLFormControl
              type="text"
              size="sm"
              value={term}
              disabled={defineBusy}
              maxLength={160}
              aria-label="定義する用語"
              placeholder="用語・略語を入力"
              onChange={event => {
                setDefinition('')
                setDefineErr('')
                setContext('')
                setTerm(event.target.value)
              }}
            />
            <OLButton
              type="submit"
              variant="secondary"
              size="sm"
              isLoading={defineBusy}
              loadingLabel="定義中"
              disabled={!term.trim()}
            >
              定義する
            </OLButton>
          </form>
          {context && <small>選択語と前後の文を LLM に送信</small>}
          {defineErr && <div role="alert">{defineErr}</div>}
          {definition && (
            <div className="semantic-reader-definition" role="status">
              {definition}
            </div>
          )}
        </section>
        <section>
          <h5>
            <MaterialIcon type="find_in_page" unfilled />
            スキミング
          </h5>
          <div className="semantic-reader-labels">
            {(['goal', 'method', 'result'] as const).map(label => {
              const count = skimItems.filter(
                item => item.label === label
              ).length
              const legend = (
                <span className="semantic-reader-key">
                  <span style={{ backgroundColor: rgba(label, 1) }} />
                  {LABEL_TEXT[label]}
                  {skimItems.length > 0 && <b>{count}</b>}
                </span>
              )
              return skimItems.length ? (
                <OLFormCheckbox
                  id={`reader-${label}`}
                  key={label}
                  label={legend}
                  checked={labelsOn[label]}
                  onChange={event => {
                    const checked = event.currentTarget.checked
                    setLabelsOn(previous => ({ ...previous, [label]: checked }))
                  }}
                />
              ) : (
                <React.Fragment key={label}>{legend}</React.Fragment>
              )
            })}
          </div>
          {skimItems.length > 0 && (
            <>
              <OLFormCheckbox
                type="switch"
                id="reader-overlay"
                label="PDF にハイライトを表示"
                checked={overlayOn}
                onChange={e => setOverlayOn(e.currentTarget.checked)}
              />
              <label className="semantic-reader-row">
                不透明度
                <input
                  type="range"
                  aria-label="ハイライトの不透明度"
                  disabled={!overlayOn}
                  min={0.05}
                  max={0.8}
                  step={0.05}
                  value={opacity}
                  onChange={event => setOpacity(Number(event.target.value))}
                />
                <span>{Math.round(opacity * 100)}%</span>
              </label>
            </>
          )}
          <OLButton
            size="sm"
            variant={skimItems.length ? 'secondary' : 'primary'}
            onClick={runSkim}
            isLoading={skimBusy}
            loadingLabel="抽出中"
            disabled={!pdf}
          >
            {skimItems.length ? '再抽出する' : '抽出する'}
          </OLButton>
          {skimErr && <div role="alert">{skimErr}</div>}
          {skimItems.length ? (
            <div className="semantic-reader-passages">
              {skimItems
                .filter(item => labelsOn[item.label])
                .map(item => (
                  <div
                    key={item.quote}
                    style={{ borderColor: rgba(item.label, 1) }}
                  >
                    <strong>{LABEL_TEXT[item.label]}</strong>
                    {item.quote}
                  </div>
                ))}
              {!skimItems.some(item => labelsOn[item.label]) && (
                <small>表示する分類を選択してください。</small>
              )}
            </div>
          ) : (
            <small>
              {pdf
                ? 'LLM に送信する本文は最大20万文字です。'
                : '内蔵 PDF プレビューを開いてください。'}
            </small>
          )}
        </section>
        <section>
          <div className="semantic-reader-row">
            <h5>
              <MaterialIcon type="text_snippet" unfilled />
              目次
            </h5>
            <small>{outline.length ? 'PDF' : 'LaTeX'}</small>
          </div>
          {tocErr && <div role="alert">{tocErr}</div>}
          {!headings.length && !tocErr && <small>見出しがありません</small>}
          <nav aria-label="目次">
            {headings.map(({ title, depth, disabled, hint, jump }, i) => (
              <button
                key={i}
                type="button"
                title={hint}
                disabled={disabled}
                onClick={jump}
                style={{
                  paddingInlineStart:
                    8 + Math.min(5, Math.max(0, depth - rootDepth)) * 14,
                }}
              >
                {title || '（無題）'}
              </button>
            ))}
          </nav>
          {jumpNote && <small role="status">{jumpNote}</small>}
        </section>
      </div>
    </div>
  )
}
