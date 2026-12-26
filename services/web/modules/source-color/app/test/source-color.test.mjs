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
  removeSourceColor,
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

test('tokenizeCode classifies JS keywords, types, functions, strings, numbers, constants and comments', () => {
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
  assert.ok(byKind('number').includes('100'))
  assert.ok(byKind('string').includes('"Hello"'))
  assert.ok(byKind('constant').includes('true'))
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
  assert.ok(byKind('string').includes('"Hello"'))
  assert.ok(byKind('constant').includes('True'))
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
  assert.ok(byKind('number').includes('0'))
})

test('option B boundaries: arrow functions, type declarations, new/class names', () => {
  const js = 'const add = (a, b) => a + b; const x = 1; class Demo {} new Foo(); function bar() {}'
  const spans = tokenizeCode(js, 'javascript')
  const byKind = (kind) =>
    spans.filter(span => span.kind === kind).map(span => js.slice(span.from, span.to))

  assert.ok(byKind('function').includes('add'))
  assert.ok(byKind('function').includes('bar'))
  assert.ok(!byKind('function').includes('x'))
  assert.ok(byKind('type').includes('Demo'))
  assert.ok(byKind('type').includes('Foo'))
  assert.ok(!byKind('function').includes('Foo'))

  const cFunctionPointer = 'int (*fp)(int x) { return 0; }'
  const cSpans = tokenizeCode(cFunctionPointer, 'c')
  assert.equal(cSpans.filter(s => s.kind === 'function').length, 0)
  assert.ok(cSpans.filter(s => s.kind === 'type').length >= 2)
})

test('option B lexer fixes: Rust lifetimes/chars/nested comments, JS regex/templates, numeric suffixes', () => {
  const rust = "fn foo<'a>(x: &'a str) -> &'a str { x }"
  const rustSpans = tokenizeCode(rust, 'rust')
  assert.ok(rustSpans.some(s => s.kind === 'keyword' && rust.slice(s.from, s.to) === 'fn'))
  assert.ok(rustSpans.some(s => s.kind === 'function' && rust.slice(s.from, s.to) === 'foo'))
  assert.equal(rustSpans.filter(s => s.kind === 'string').length, 0)

  const rustMisc = "let c = 'x'; /* outer /* inner */ still outer */"
  const rusty = tokenizeCode(rustMisc, 'rust')
  assert.ok(rusty.some(s => s.kind === 'string' && rustMisc.slice(s.from, s.to) === "'x'"))
  assert.ok(rusty.some(s => s.kind === 'comment' &&
    rustMisc.slice(s.from, s.to) === '/* outer /* inner */ still outer */'))

  const js = 'const r = /foo\\/bar/g; // c\nconst s = `hello ${name}`;\nconst n = 100n;'
  const jsSpans = tokenizeCode(js, 'javascript')
  assert.ok(jsSpans.some(s => s.kind === 'string' && js.slice(s.from, s.to) === '/foo\\/bar/g'))
  assert.ok(jsSpans.some(s => s.kind === 'string' &&
    js.slice(s.from, s.to) === '`hello ${name}`'))
  assert.ok(jsSpans.some(s => s.kind === 'comment' && js.slice(s.from, s.to) === '// c'))
  assert.ok(jsSpans.some(s => s.kind === 'number' && js.slice(s.from, s.to) === '100n'))

  const cCode = 'long x = 100L;'
  assert.ok(tokenizeCode(cCode, 'c').some(s => s.kind === 'number' && cCode.slice(s.from, s.to) === '100L'))
  const rustNum = 'let x: u8 = 1u8;'
  assert.ok(tokenizeCode(rustNum, 'rust').some(s => s.kind === 'number' && rustNum.slice(s.from, s.to) === '1u8'))
  const pyNum = 'z = 1j'
  assert.ok(tokenizeCode(pyNum, 'python').some(s => s.kind === 'number' && pyNum.slice(s.from, s.to) === '1j'))
})

test('Python docstrings are strings (not comments)', () => {
  const code = '"""doc"""\n# comment\nx = "hi"'
  const spans = tokenizeCode(code, 'python')
  assert.ok(spans.some(s => s.kind === 'string' && code.slice(s.from, s.to) === '"""doc"""'))
  assert.ok(spans.some(s => s.kind === 'string' && code.slice(s.from, s.to) === '"hi"'))
  assert.ok(spans.some(s => s.kind === 'comment' && code.slice(s.from, s.to) === '# comment'))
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
  assert.equal(standard.string, THEMES[0].palette.string)
  assert.equal(standard.number, THEMES[0].palette.number)
  assert.equal(standard.constant, THEMES[0].palette.constant)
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
  assert.ok(result.text.includes('(*@\\textcolor[HTML]{d99a1a}{100}@*)'))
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

test('removeSourceColor round-trips verbatim: removes colors, preamble and marker', () => {
  const source = [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\begin{verbatim}',
    'const x = 100; // comment',
    '\\end{verbatim}',
    '\\end{document}',
  ].join('\n')

  const applied = rewriteTexSource(source, DEFAULT_SETTINGS)
  assert.ok(applied.text.includes('% source-color: orig-env=verbatim'))
  const removed = removeSourceColor(applied.text)
  const expectedWithoutColors = source.replace(
    '\\begin{document}',
    '\\usepackage{listings}\n\\usepackage{xcolor}\n\\begin{document}'
  )
  assert.equal(removed.text, expectedWithoutColors)
  assert.equal(removed.removedBlocks, 1)
  assert.equal(removed.preambleRemoved, true)
  assert.ok(!removed.text.includes('\\textcolor'))
  // Packages are persistent: they remain after colour removal.
  assert.ok(removed.text.includes('\\usepackage{listings}'))
  assert.ok(removed.text.includes('\\usepackage{xcolor}'))
  assert.ok(!removed.text.includes('\\lstset{escapeinside='))
  assert.ok(!removed.text.includes('source-color: orig-env='))
  assert.ok(!removed.text.includes('preamble-begin'))
  // Re-applying after colour removal does not duplicate packages.
  const reapplied = rewriteTexSource(removed.text, DEFAULT_SETTINGS)
  assert.equal((reapplied.text.match(/\\usepackage\{listings\}/g) ?? []).length, 1)
  assert.equal((reapplied.text.match(/\\usepackage\{xcolor\}/g) ?? []).length, 1)
})

test('removeSourceColor keeps original lstlisting and existing preamble packages', () => {
  const source = [
    '\\documentclass{article}',
    '\\usepackage{listings}',
    '\\begin{document}',
    '\\begin{lstlisting}[language=Python]',
    'def greet(name: str):',
    '    print("Hi")  # comment',
    '\\end{lstlisting}',
    '\\end{document}',
  ].join('\n')

  const applied = rewriteTexSource(source, DEFAULT_SETTINGS)
  assert.ok(applied.text.includes('\\begin{lstlisting}[language=Python]'))
  const removed = removeSourceColor(applied.text)
  const expectedWithXcolor = source.replace(
    '\\begin{document}',
    '\\usepackage{xcolor}\n\\begin{document}'
  )
  assert.equal(removed.text, expectedWithXcolor)
  assert.equal(removed.removedBlocks, 1)
  assert.equal(removed.preambleRemoved, true)
  assert.equal((removed.text.match(/\\usepackage\{listings\}/g) ?? []).length, 1)
  assert.equal((removed.text.match(/\\usepackage\{xcolor\}/g) ?? []).length, 1)
  assert.equal(removeSourceColor(removed.text).removedBlocks, 0)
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



