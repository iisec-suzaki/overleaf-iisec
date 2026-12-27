/**
 * ソースエディタ拡張: `\cite{...}` ホバーで引用カードを表示します（issue #39）。
 *
 * Semantic Reader のインライン引用カードの相当機能です。`\cite` コマンド
 * （cite/citep/citet/autocite/textcite/parencite）の範囲にマウスを置くと、
 * プロジェクトの .bib から取得した書誌情報（題名・著者・会議/誌・年・URL）を
 * ポップオーバー表示します。ボタンから LLM による AI 要約（TLDR）も取得できます。
 *
 */
import { citationAt } from './citations'
import { closeHoverTooltips, hoverTooltip, EditorView } from '@codemirror/view'
import getMeta from '@/utils/meta'
import { getJSON, postJSON } from '@/infrastructure/fetch-json'

type BibEntry = {
  key: string
  title?: string
  authors?: string
  year?: string
  venue?: string
  url?: string
}

const projectId = String(getMeta('ol-project_id') || '')
const api = `/semantic-reader-api/${projectId}`

let loading: Promise<Map<string, BibEntry>> | undefined
let expires = 0

function loadBib() {
  if (!loading || Date.now() > expires) {
    expires = Date.now() + 30000
    loading = getJSON<{ entries: BibEntry[] }>(`${api}/bib`)
      .then(
        data => new Map(data.entries.map(entry => [entry.key, entry] as const))
      )
      .catch(error => {
        loading = undefined
        throw error
      })
  }
  return loading
}

function card(keys: string[]) {
  const dom = document.createElement('div')
  dom.className = 'semantic-cite-card'
  dom.textContent = '読み込み中…'
  loadBib()
    .then(entries => {
      dom.textContent = ''
      for (const key of keys) {
        const entry = entries.get(key)
        const block = document.createElement('div')
        block.className = 'semantic-cite-entry'
        if (!entry) {
          const p = document.createElement('div')
          p.textContent = `@${key}（.bib に見つかりません）`
          p.className = 'semantic-cite-meta'
          block.appendChild(p)
          dom.appendChild(block)
          continue
        }
        const title = document.createElement('div')
        title.textContent = entry.title || key
        title.className = 'semantic-cite-title'
        block.appendChild(title)
        const metaLines = [
          entry.authors ? entry.authors.replace(/\s+and\s+/g, ', ') : '',
          [entry.venue, entry.year].filter(Boolean).join(', '),
        ].filter(Boolean)
        for (const t of metaLines) {
          const lineEl = document.createElement('div')
          lineEl.textContent = t
          lineEl.className = 'semantic-cite-meta'
          block.appendChild(lineEl)
        }
        const actions = document.createElement('div')
        actions.className = 'semantic-cite-actions'
        if (entry.url) {
          const a = document.createElement('a')
          a.href = /^https?:\/\//i.test(entry.url)
            ? entry.url
            : `https://doi.org/${entry.url}`
          a.textContent = '文献を開く'
          a.target = '_blank'
          a.rel = 'noreferrer'
          actions.appendChild(a)
        }
        // オンデマンドの AI 要約（TLDR）。
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.textContent = 'AI 要約'
        btn.title = '書誌情報と .bib 内の抄録を LLM に送信して要約します'
        btn.className = 'btn btn-secondary btn-sm'
        const out = document.createElement('div')
        out.setAttribute('role', 'status')
        btn.onclick = async ev => {
          ev.preventDefault()
          ev.stopPropagation()
          btn.disabled = true
          out.textContent = '要約中…'
          try {
            const d = await postJSON<{
              ok: boolean
              summary?: string
              message?: string
            }>(`${api}/summary`, { body: { key } })
            out.textContent = d?.ok
              ? d.summary || '要約を取得できませんでした'
              : d?.message || '要約に失敗しました'
          } catch {
            out.textContent = '要約に失敗しました'
          }
          btn.disabled = false
        }
        actions.prepend(btn)
        block.appendChild(actions)
        block.appendChild(out)
        dom.appendChild(block)
      }
    })
    .catch(() => {
      dom.textContent = '書誌情報の取得に失敗しました'
    })
  return dom
}

let popup: HTMLElement | undefined

export function showCitation(
  keys: string[],
  event: MouseEvent,
  jump?: () => void
) {
  popup?.remove()
  const root = document.createElement('div')
  popup = root
  root.popover = 'auto'
  root.className = 'semantic-cite-popup'
  root.append(card(keys))
  if (jump) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'btn btn-secondary btn-sm'
    button.textContent = '参考文献へ移動'
    button.onclick = () => {
      root.remove()
      jump()
    }
    root.append(button)
  }
  document.body.append(root)
  root.addEventListener('toggle', () => {
    if (!root.matches(':popover-open')) {
      root.remove()
      if (popup === root) popup = undefined
    }
  })
  if (typeof root.showPopover === 'function') root.showPopover()
  else {
    root.style.position = 'fixed'
    root.style.zIndex = '1100'
    document.addEventListener('mousedown', function dismiss(e) {
      if (!root.contains(e.target as Node)) {
        root.remove()
        document.removeEventListener('mousedown', dismiss)
      }
    })
  }
  root.style.left =
    Math.max(0, Math.min(event.clientX, innerWidth - 380)) + 'px'
  root.style.top = Math.min(event.clientY + 8, innerHeight * 0.45) + 'px'
}

function findCitation(view: EditorView, pos: number) {
  const line = view.state.doc.lineAt(pos)
  const hit = citationAt(line.text, pos - line.from)
  if (!hit) return null
  return { pos: line.from + hit.from, end: line.from + hit.to, keys: hit.keys }
}

export const extension = () => [
  hoverTooltip(
    (view, pos) => {
      if (popup?.isConnected) return null
      const hit = findCitation(view, pos)
      return hit && { ...hit, create: () => ({ dom: card(hit.keys) }) }
    },
    { hoverTime: 200 }
  ),
  EditorView.domEventHandlers({
    click(event, view) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.detail !== 1 ||
        !view.state.selection.main.empty
      )
        return false
      const pos = view.posAtCoords(event)
      const hit = pos === null ? null : findCitation(view, pos)
      if (hit) {
        view.dispatch({ effects: closeHoverTooltips })
        showCitation(hit.keys, event)
      }
      return false
    },
  }),
]
