// semantic-reader モジュールの純粋関数テストです（issue #39）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  extractJsonLoose,
  normalizeSkimItems,
  parseBibtex,
  parseTexHeadings,
} from '../src/SemanticTextUtil.mjs'

test('parseBibtex extracts key/title/authors/year/venue from entries', () => {
  const bib = `
% comment line
@article{smith2020,
  title = {A {Nested} Title},
  author = {Smith, A. and Jones, B.},
  journal = {Journal of Tests},
  year = {2020},
  url = {https://example.com/paper},
}
@comment{ignored}
@inbook{doe2019,
  title = "Book {Chapter}",
  booktitle = {Big Book},
  year = 2019
}
`
  const entries = parseBibtex(bib)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].key, 'smith2020')
  assert.equal(entries[0].title, 'A {Nested} Title')
  assert.equal(entries[0].authors, 'Smith, A. and Jones, B.')
  assert.equal(entries[0].venue, 'Journal of Tests')
  assert.equal(entries[0].year, '2020')
  assert.equal(entries[0].url, 'https://example.com/paper')
  assert.equal(entries[1].venue, 'Big Book')
  assert.equal(entries[1].type, 'inbook')
})

test('parseBibtex ignores @string/@preamble and unbalanced junk', () => {
  const bib = '@string{foo = "bar"}\n@preamble{"x"}\ntext @@@'
  const entries = parseBibtex(bib)
  assert.equal(entries.length, 0)
})

test('parseTexHeadings returns headings with file/line and strips comments', () => {
  const docs = {
    'main.tex': {
      lines: [
        '\\section{Intro}',
        ' % \\subsection{commented}',
        '\\subsection{Deep \\textbf{Title}}',
      ],
    },
    'other.bib': { lines: ['\\section{not tex}'] },
  }
  const toc = parseTexHeadings(docs)
  assert.equal(toc.length, 2)
  assert.equal(toc[0].file, 'main.tex')
  assert.equal(toc[0].line, 1)
  assert.equal(toc[0].level, 'section')
  assert.equal(toc[0].title, 'Intro')
  assert.equal(toc[1].level, 'subsection')
  assert.equal(toc[1].title, 'Deep Title')
})

test('extractJsonLoose tolerates fences/prose around JSON', () => {
  assert.deepEqual(extractJsonLoose('```json\n{"items":[]}\n```'), {
    items: [],
  })
  assert.deepEqual(extractJsonLoose('Here: [1,2] done'), [1, 2])
  assert.equal(extractJsonLoose('no json'), null)
})

test('normalizeSkimItems keeps only valid labels and short quotes', () => {
  const items = normalizeSkimItems({
    items: [
      { label: 'goal', quote: 'Our  goal\n is X.' },
      { label: 'other', quote: 'bad label' },
      { label: 'method', quote: '' },
      { label: 'result', quote: 'x'.repeat(700) },
      { label: 'RESULT', quote: 'we found Y' },
    ],
  })
  assert.equal(items.length, 2)
  assert.equal(items[0].quote, 'Our goal is X.')
  assert.equal(items[1].label, 'result')
})

test('normalizeSkimItems accepts raw JSON text', () => {
  const items = normalizeSkimItems(
    '{"items":[{"label":"method","quote":"we do Z"}]}'
  )
  assert.equal(items.length, 1)
  assert.equal(items[0].label, 'method')
})
