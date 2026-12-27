import type { PDFDocumentProxy } from 'pdfjs-dist'

export type SkimItem = { label: 'goal' | 'method' | 'result'; quote: string }
type Outline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>
export type Bookmark = Pick<Outline[number], 'title' | 'dest'> & {
  depth: number
}

export function bookmarks(outline: Outline | null, depth = 0): Bookmark[] {
  return (outline || []).flatMap(({ title, dest, items }) => [
    { title, dest, depth },
    ...bookmarks(items, depth + 1),
  ])
}

export async function readPdf(pdf: PDFDocumentProxy, signal: AbortSignal) {
  let text = ''
  const limit = 200000
  for (let n = 1; n <= pdf.numPages && text.length < limit; n++) {
    signal.throwIfAborted()
    const page = await pdf.getPage(n)
    const { items } = await page.getTextContent()
    for (const item of items) {
      if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ')
    }
    text += '\n'
  }
  signal.throwIfAborted()
  return text.slice(0, limit).trim()
}

function compact(text: string) {
  return text.normalize('NFKC').replace(/\s/g, '')
}

// PDF.js splits text into runs even within words. Ignore whitespace and
// marked-content wrappers, retaining the original spans for cleanup.
export function highlightPage(
  layer: Element,
  targets: SkimItem[],
  color: (label: string) => string
) {
  let text = ''
  const runs = []
  for (const span of layer.querySelectorAll<HTMLElement>(
    'span[role="presentation"]:not(.markedContent)'
  )) {
    const start = text.length
    text += compact(span.textContent || '')
    if (text.length > start) runs.push({ span, start, end: text.length })
  }
  const previous = new Map<HTMLElement, string>()
  for (const { label, quote } of targets) {
    const key = compact(quote)
    if (!key) continue
    let i = text.indexOf(key)
    while (i !== -1) {
      const end = i + key.length
      for (const run of runs) {
        if (run.start >= end) break
        if (run.end <= i || previous.has(run.span)) continue
        previous.set(run.span, run.span.style.backgroundColor)
        run.span.style.backgroundColor = color(label)
      }
      i = text.indexOf(key, end)
    }
  }
  return () =>
    previous.forEach((background, span) => {
      span.style.backgroundColor = background
    })
}
