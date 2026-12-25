// Source Color module pure-function tests (issue #33).
// Node 24 executes the TypeScript utility via type stripping.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  findCodeBlocks,
  resolveLanguageForBlock,
  tokenizeCode,
  detectLanguage,
  collectHighlightSpans,
  rewriteTexSource,
  escapeTexText,
  DEFAULT_SETTINGS,
  LANGUAGES,
  THEMES,
  themePalette,
  CSS_VARIABLES,
} from '../../frontend/js/util/source-color.ts'

test('findCodeBlocks finds verbatim and lstlisting environments', () => {
  const source = [
    'before',
    '\\begin{verbatim}',
    'const x = 1;',
    '\\end{verbatim}',
    '\\begin{lstlisting}[language=Python]',
    'print("Hi")',
    '\\end{lstlisting}',
    '\\begin{Verbatim}',
    'int main() { return 0; }',
    '\\end{Verbatim}',
  ].join('\n')

  const blocks = findCodeBlocks(source)
  assert.equal(blocks.length, 3)
  assert.equal(blocks[0].environment, 'verbatim')
  assert.equal(blocks[0].content, '\nconst x = 1;\n')
  assert.equal(blocks[1].environment, 'lstlisting')
  assert.equal(blocks[1].content, '\nprint("Hi")\n')
  assert.equal(blocks[1].languageOption, 'Python')
  assert.equal(blocks[2].environment, 'Verbatim')
})

test('tokenizeCode classifies JS keywords, types, functions, literals and comments', () => {
  const code = [
    'const count = 100;',
    'async function main(name: string) {',
    '  console.log("Hello", true); // comment',
    '  return count + 1;',
    '}',
  ].join('\n')

  const spans = tokenizeCode(code, 'javascript')
  const byKind = (kind) =>
    spans.filter(span => span.kind === kind).map(span => code.slice(span.from, span.to))

  assert.ok(byKind('keyword').includes('const'))
  assert.ok(byKind('keyword').includes('async'))
  assert.ok(byKind('keyword').includes('await') === false)
  assert.ok(byKind('keyword').includes('return'))
  assert.ok(byKind('type').includes('string'))
  assert.ok(byKind('function').includes('main'))
  assert.ok(byKind('function').includes('log'))
  assert.ok(byKind('literal').includes('100'))
  assert.ok(byKind('literal').includes('"Hello"'))
  assert.ok(byKind('literal').includes('true'))
  assert.ok(byKind('comment').includes('// comment'))
})

test('tokenizeCode handles Python comments, strings and def names', () => {
  const code = [
    'def greet(name):',
    '    print("Hello", name)  # greet',
    '    return True',
  ].join('\n')
  const spans = tokenizeCode(code, 'python')
  const byKind = (kind) =>
    spans.filter(span => span.kind === kind).map(span => code.slice(span.from, span.to))

  assert.ok(byKind('keyword').includes('def'))
  assert.ok(byKind('keyword').includes('return'))
  assert.ok(byKind('function').includes('greet'))
  assert.ok(byKind('function').includes('print'))
  assert.ok(byKind('literal').includes('"Hello"'))
  assert.ok(byKind('literal').includes('True'))
  assert.ok(byKind('comment').includes('# greet'))
})

test('tokenizeCode handles C++ block comments and types', () => {
  const code = '/* note */\nint main() { return 0; }'
  const spans = tokenizeCode(code, 'cpp')
  const byKind = (kind) =>
    spans.filter(span => span.kind === kind).map(span => code.slice(span.from, span.to))

  assert.ok(byKind('comment').includes('/* note */'))
  assert.ok(byKind('type').includes('int'))
  assert.ok(byKind('keyword').includes('return'))
  assert.ok(byKind('function').includes('main'))
  assert.ok(byKind('literal').includes('0'))
})

test('detectLanguage chooses JavaScript, Python, C, C++ and Go', () => {
  assert.equal(detectLanguage('const x = 100; async function main() { return x; }'), 'javascript')
  assert.equal(detectLanguage('def main():\n    print("Hello")\n'), 'python')
  assert.equal(detectLanguage('#include <stdio.h>\nint main() { printf("Hi"); return 0; }'), 'c')
  assert.equal(detectLanguage('#include <iostream>\nint main() { std::cout << "Hi"; }'), 'cpp')
  assert.equal(detectLanguage('package main\nfunc main() { fmt.Println("Hi") }\n'), 'go')
})

test('resolveLanguageForBlock honours lstlisting option, global setting, auto', () => {
  const block = {
    environment: 'lstlisting',
    contentStart: 0,
    contentEnd: 0,
    content: 'print("Hi")',
    languageOption: 'Python',
  }

  assert.equal(resolveLanguageForBlock(block, DEFAULT_SETTINGS), 'python')
  assert.equal(
    resolveLanguageForBlock(block, { ...DEFAULT_SETTINGS, language: 'java' }),
    'python'
  )

  const verbatim = {
    environment: 'verbatim',
    contentStart: 0,
    contentEnd: 0,
    content: '#include <stdio.h>\nint main() { printf("Hi"); }',
    languageOption: null,
  }
  assert.equal(resolveLanguageForBlock(verbatim, { ...DEFAULT_SETTINGS, language: 'go' }), 'go')
  assert.equal(resolveLanguageForBlock(verbatim, DEFAULT_SETTINGS), 'c')
})

test('collectHighlightSpans maps relative token ranges to document offsets', () => {
  const source = '\\begin{verbatim}\nconst x = 1;\n\\end{verbatim}'
  const spans = collectHighlightSpans(source, DEFAULT_SETTINGS)
  assert.ok(spans.length > 0)
  assert.equal(source.slice(spans[0].from, spans[0].to), 'const')
  assert.equal(spans[0].kind, 'keyword')

  const disabled = collectHighlightSpans(source, { ...DEFAULT_SETTINGS, enabled: false })
  assert.equal(disabled.length, 0)
})

test('theme and palette configuration are coherent', () => {
  assert.equal(LANGUAGES.length, 8)
  assert.ok(THEMES.some(theme => theme.id === 'standard'))
  const standard = themePalette('standard')
  assert.equal(standard.keyword, THEMES[0].palette.keyword)
  assert.equal(standard.type, THEMES[0].palette.type)
  assert.equal(standard.function, THEMES[0].palette.function)
  assert.equal(standard.literal, THEMES[0].palette.literal)
  assert.equal(standard.comment, THEMES[0].palette.comment)
  assert.equal(CSS_VARIABLES.keyword, '--ol-source-color-keyword')
})

test('escapeTexText converts TeX-special source characters to text-mode macros', () => {
  assert.equal(
    escapeTexText('foo_bar%{}\\$#&^~'),
    'foo\\_bar\\%\\textbraceleft{}\\textbraceright{}\\textbackslash{}\\textdollar{}\\#\\&\\textasciicircum{}\\textasciitilde{}'
  )
})

test('rewriteTexSource converts verbatim to lstlisting and emits per-token textcolor', () => {
  const source = [
    '\\documentclass{article}',
    '\\begin{document}',
    'before text',
    '\\begin{verbatim}',
    'const x = 100; // comment',
    '\\end{verbatim}',
    'after text',
    '\\end{document}',
  ].join('\n')

  const result = rewriteTexSource(source, DEFAULT_SETTINGS)
  assert.equal(result.transformedBlocks, 1)
  assert.equal(result.preambleInserted, true)
  assert.ok(result.text.includes('\\usepackage{listings}'))
  assert.ok(result.text.includes('\\usepackage{xcolor}'))
  assert.ok(result.text.includes('\\lstset{escapeinside={(*@}{@*)}}'))
  assert.ok(result.text.includes('\\begin{lstlisting}'))
  assert.ok(result.text.includes('\\end{lstlisting}'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{9b5de5}{const}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{e56b3c}{100}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{4d9f56}{// comment}@*)'))
  assert.ok(result.text.indexOf('\\usepackage{listings}') < result.text.indexOf('\\begin{document}'))
})

test('rewriteTexSource preserves lstlisting language option and escapes special chars', () => {
  const source = [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\begin{lstlisting}[language=Python]',
    'def greet(name: str):',
    '    print("a_b%c{}")  # comment',
    '\\end{lstlisting}',
    '\\end{document}',
  ].join('\n')

  const result = rewriteTexSource(source, DEFAULT_SETTINGS)
  assert.equal(result.transformedBlocks, 1)
  assert.ok(result.text.includes('\\begin{lstlisting}[language=Python]'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{9b5de5}{def}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{2e86c1}{str}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{b8860d}{greet}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{b8860d}{print}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{e56b3c}{"a\\_b\\%c\\textbraceleft{}\\textbraceright{}"}@*)'))
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{4d9f56}{\\# comment}@*)'))
})

test('rewriteTexSource does nothing when disabled or without code blocks', () => {
  const plain = '\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}'
  assert.equal(rewriteTexSource(plain, DEFAULT_SETTINGS).transformedBlocks, 0)
  assert.equal(rewriteTexSource(plain, DEFAULT_SETTINGS).text, plain)

  const source = '\\begin{verbatim}\nconst x = 1;\n\\end{verbatim}'
  const disabled = rewriteTexSource(source, { ...DEFAULT_SETTINGS, enabled: false })
  assert.equal(disabled.transformedBlocks, 0)
  assert.equal(disabled.text, source)
})

test('repeated application is idempotent: no nested or duplicated commands', () => {
  const source = [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\begin{verbatim}',
    'const x = 100; // comment',
    '\\end{verbatim}',
    '\\end{document}',
  ].join('\n')

  const first = rewriteTexSource(source, DEFAULT_SETTINGS)
  const second = rewriteTexSource(first.text, DEFAULT_SETTINGS)
  assert.equal(second.text, first.text)
  assert.equal(second.preambleInserted, false)
  assert.equal(
    second.text.split('(*@').length,
    first.text.split('(*@').length
  )
})

test('theme change re-colors the same wrappers without increasing command count', () => {
  const source = [
    '\\begin{verbatim}',
    'const x = 100; // comment',
    '\\end{verbatim}',
  ].join('\n')
  const first = rewriteTexSource(source, DEFAULT_SETTINGS)
  const recolored = rewriteTexSource(first.text, {
    ...DEFAULT_SETTINGS,
    theme: 'pastel',
    palette: themePalette('pastel'),
  })

  assert.equal(
    recolored.text.split('(*@').length,
    first.text.split('(*@').length
  )
  assert.ok(recolored.text.includes('(*@\\textcolor[HTML]{8ab4ff}{const}@*)'))
  assert.ok(!recolored.text.includes('(*@\\textcolor[HTML]{9b5de5}{const}@*)'))
})



