import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  citationAt,
  pdfCitationKey,
} from '../../frontend/js/extensions/citations.ts'
import {
  bookmarks,
  highlightPage,
  readPdf,
} from '../../frontend/js/rail/pdf-reader.ts'
import {
  normalizeSkimItems,
  parseTexHeadings,
} from '../src/SemanticTextUtil.mjs'

test('citation positions are line relative and handle multiple keys and optional notes', () => {
  const line = '例 \\citep*[see][p. 3]{a, b} % \\cite{ignored}'
  const hit = citationAt(line, line.indexOf('p.'))
  assert.deepEqual(hit.keys, ['a', 'b'])
  assert.equal(hit.from, 2)
  assert.equal(citationAt(line, hit.to), null)
  assert.equal(citationAt(line, line.indexOf('ignored')), null)
  assert.equal(citationAt('\\nocite{*}', 1), null)
})

test('only PDF citation links are intercepted, including biblatex destinations', () => {
  assert.equal(pdfCitationKey('#cite.a%3Ab'), 'a:b')
  assert.equal(pdfCitationKey('#cite.0@abc'), 'abc')
  assert.equal(pdfCitationKey('#section.2'), null)
  assert.equal(pdfCitationKey('https://example.org/#cite.a'), null)
  assert.equal(pdfCitationKey('#cite.%ZZ'), null)
})

test('outline preserves PDF destination and depth, source fallback uses file-tree paths', () => {
  assert.deepEqual(bookmarks(null), [])
  assert.deepEqual(
    bookmarks([
      { title: 'A', dest: 'a', items: [{ title: 'B', dest: [1], items: [] }] },
    ]),
    [
      { title: 'A', dest: 'a', depth: 0 },
      { title: 'B', dest: [1], depth: 1 },
    ]
  )
  assert.equal(
    parseTexHeadings({ '/src/main.tex': { lines: ['\\section{A}'] } })[0].file,
    'src/main.tex'
  )
})

test('PDF extraction respects page order, abort and length limit', async () => {
  const controller = new AbortController()
  const pdf = {
    numPages: 3,
    async getPage(n) {
      assert.ok(n < 3)
      return {
        async getTextContent() {
          return {
            items: [
              { type: 'beginMarkedContent' },
              { str: n === 1 ? 'First' : 'B'.repeat(200001) },
            ],
          }
        },
      }
    },
  }
  const result = await readPdf(pdf, controller.signal)
  assert.equal(result.length, 200000)
  assert.ok(result.startsWith('First \nB'))
  controller.abort()
  await assert.rejects(readPdf(pdf, controller.signal), { name: 'AbortError' })
})

test('skimming discards fabricated and duplicate passages', () => {
  const items = ['検 証', '検証', 'missing'].map(quote => ({
    quote,
    label: 'result',
  }))
  assert.deepEqual(normalizeSkimItems(items, '検証した。'), [items[0]])
})

test('Japanese and ligatures across spans match, cleanup restores background', () => {
  const spans = ['Intro', '手', '法', 'ﬁndings', 'End'].map(textContent => ({
    textContent,
    style: { backgroundColor: 'old' },
  }))
  const cleanup = highlightPage(
    { querySelectorAll: () => spans },
    [{ label: 'method', quote: '手法 findings' }],
    label => label
  )
  assert.deepEqual(
    spans.map(s => s.style.backgroundColor),
    ['old', 'method', 'method', 'method', 'old']
  )
  cleanup()
  assert.ok(spans.every(s => s.style.backgroundColor === 'old'))
})
