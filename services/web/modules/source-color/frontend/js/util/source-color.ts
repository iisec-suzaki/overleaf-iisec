/**
 * Source Color module core utilities (issue #33).
 *
 * Pure functions for:
 *  - finding verbatim / listings source-code environments in a LaTeX document
 *  - choosing a programming language (explicit option, setting, or auto-detection)
 *  - tokenising code into keyword / type / function / string / number / constant / comment
 *  - palette themes, TeX source rewriting (idempotent), and persisted settings
 *
 * Redefined categories (issue #33 option B):
 *  keyword  = reserved language keywords
 *  type     = built-in/declared type names
 *  function = function definitions/calls (not arbitrary identifiers)
 *  string   = quoted strings, char literals, templates/regex literals
 *  number   = numeric literals (including language suffixes)
 *  constant = boolean / null-like constants
 *  comment  = line/block comments
 */

export type SyntaxKind =
  | 'keyword'
  | 'type'
  | 'function'
  | 'string'
  | 'number'
  | 'constant'
  | 'comment'

export type Palette = Record<SyntaxKind, string>

export type SourceColorSettings = {
  enabled: boolean
  language: string
  theme: string
  palette: Palette
}

export type CodeBlock = {
  environment: string
  beginStart: number
  contentStart: number
  contentEnd: number
  content: string
  /** Optional language=... option written inside a lstlisting argument. */
  languageOption: string | null
}

export type RewriteResult = {
  text: string
  transformedBlocks: number
  preambleInserted: boolean
}

export type RemoveResult = {
  text: string
  removedBlocks: number
  preambleRemoved: boolean
}

export type TokenSpan = {
  from: number
  to: number
  kind: SyntaxKind
}

export type HighlightSpan = TokenSpan

export const SUPPORTED_ENVIRONMENTS = [
  'verbatim',
  'verbatim*',
  'Verbatim',
  'boxedverbatim',
  'lstlisting',
]

export const SYNTAX_KINDS: SyntaxKind[] = [
  'keyword',
  'type',
  'function',
  'string',
  'number',
  'constant',
  'comment',
]

export const CSS_VARIABLES: Record<SyntaxKind, string> = {
  keyword: '--ol-source-color-keyword',
  type: '--ol-source-color-type',
  function: '--ol-source-color-function',
  string: '--ol-source-color-string',
  number: '--ol-source-color-number',
  constant: '--ol-source-color-constant',
  comment: '--ol-source-color-comment',
}

export const THEMES = [
  {
    id: 'standard',
    label: '標準（IISEC 既定）',
    palette: {
      keyword: '#9b5de5',
      type: '#2e86c1',
      function: '#b8860d',
      string: '#e56b3c',
      number: '#d99a1a',
      constant: '#d1495b',
      comment: '#4d9f56',
    } satisfies Palette,
  },
  {
    id: 'pastel',
    label: 'パステル',
    palette: {
      keyword: '#8ab4ff',
      type: '#5fa8d3',
      function: '#c99a6b',
      string: '#ff9d6b',
      number: '#e6c46a',
      constant: '#d982a6',
      comment: '#6aa84f',
    } satisfies Palette,
  },
  {
    id: 'high-contrast',
    label: '高コントラスト',
    palette: {
      keyword: '#7c1fb0',
      type: '#1268b3',
      function: '#a66b00',
      string: '#dc4e1c',
      number: '#b8860b',
      constant: '#b3264a',
      comment: '#2f8a46',
    } satisfies Palette,
  },
  {
    id: 'warm',
    label: '暖色アクセント',
    palette: {
      keyword: '#a36e91',
      type: '#3d7fa6',
      function: '#b37d45',
      string: '#dd6b4a',
      number: '#c58e2f',
      constant: '#c15d7a',
      comment: '#6f8f55',
    } satisfies Palette,
  },
]

export const LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'c',
  'cpp',
  'java',
  'rust',
  'go',
]

export const LANGUAGE_LABELS: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  rust: 'Rust',
  go: 'Go',
}

const LANGUAGE_ALIASES: Record<string, string> = {
  javascript: 'javascript',
  js: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  python: 'python',
  py: 'python',
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  java: 'java',
  rust: 'rust',
  go: 'go',
  golang: 'go',
}

export function normalizeLanguage(value: string | null | undefined): string | null {
  if (!value) return null
  const cleaned = value.trim().replace(/^\{/, '').replace(/\}$/, '').toLowerCase()
  return LANGUAGE_ALIASES[cleaned] ?? null
}

type LanguageDefinition = {
  keywords: Set<string>
  types: Set<string>
  constants: Set<string>
  rust?: boolean
  nestedBlockComments?: boolean
  python: boolean
  lineComments: string[]
  blockComments: boolean
  quotes: string[]
}

const wordSet = (values: string[]) => new Set(values)

const LANGUAGE_DEFINITIONS: Record<string, LanguageDefinition> = {
  javascript: {
    keywords: wordSet([
      'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
      'do', 'switch', 'case', 'break', 'continue', 'class', 'new', 'this',
      'super', 'extends', 'static', 'async', 'await', 'import', 'export',
      'default', 'typeof', 'instanceof', 'throw', 'try', 'catch', 'finally',
      'yield', 'delete', 'of', 'in', 'from', 'as', 'debugger', 'arguments',
    ]),
    types: wordSet([
      'number', 'string', 'boolean', 'void', 'bigint', 'symbol', 'object',
      'any', 'unknown', 'never', 'Function', 'Array', 'Date', 'Map', 'Set',
      'Promise',
    ]),
    constants: wordSet([
      'true', 'false', 'null', 'undefined', 'NaN', 'Infinity',
    ]),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'", '`'],
    python: false,
  },
  typescript: {
    keywords: wordSet([
      'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
      'do', 'switch', 'case', 'break', 'continue', 'class', 'new', 'this',
      'super', 'extends', 'static', 'async', 'await', 'import', 'export',
      'default', 'typeof', 'instanceof', 'throw', 'try', 'catch', 'finally',
      'yield', 'delete', 'of', 'in', 'from', 'as', 'interface', 'type',
      'enum', 'namespace', 'declare', 'readonly', 'keyof', 'implements',
      'private', 'public', 'protected', 'abstract', 'satisfies',
    ]),
    types: wordSet([
      'number', 'string', 'boolean', 'void', 'bigint', 'symbol', 'object',
      'any', 'unknown', 'never', 'Function', 'Array', 'Date', 'Map', 'Set',
      'Promise', 'Record', 'Partial', 'Readonly', 'Pick', 'Omit',
    ]),
    constants: wordSet([
      'true', 'false', 'null', 'undefined', 'NaN', 'Infinity',
    ]),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'", '`'],
    python: false,
  },
  python: {
    keywords: wordSet([
      'def', 'return', 'if', 'elif', 'else', 'for', 'while', 'class', 'break',
      'continue', 'pass', 'raise', 'try', 'except', 'finally', 'with', 'as',
      'import', 'from', 'global', 'nonlocal', 'lambda', 'yield', 'async',
      'await', 'in', 'not', 'and', 'or', 'is', 'del', 'assert', 'super',
    ]),
    types: wordSet([
      'int', 'str', 'float', 'bool', 'list', 'dict', 'tuple', 'set', 'bytes',
      'bytearray', 'frozenset', 'complex', 'object', 'type', 'range', 'memoryview',
    ]),
    constants: wordSet(['True', 'False', 'None', 'NaN', 'Infinity']),
    lineComments: ['#'],
    blockComments: false,
    quotes: ['"', "'"],
    python: true,
  },
  c: {
    keywords: wordSet([
      'auto', 'break', 'case', 'continue', 'default', 'do', 'else', 'extern',
      'for', 'goto', 'if', 'inline', 'register', 'restrict', 'return',
      'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'volatile',
      'while', 'enum', 'const', 'asm', '_Alignas', '_Alignof', '_Atomic',
      '_Generic', '_Noreturn', '_Static_assert', '_Thread_local',
    ]),
    types: wordSet([
      'int', 'char', 'float', 'double', 'long', 'short', 'bool', 'void',
      'unsigned', 'signed', 'size_t', 'uint8_t', 'uint16_t', 'uint32_t',
      'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t',
    ]),
    constants: wordSet(['true', 'false', 'NULL', 'nullptr']),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'"],
    python: false,
  },
  cpp: {
    keywords: wordSet([
      'auto', 'break', 'case', 'continue', 'default', 'do', 'else', 'extern',
      'for', 'goto', 'if', 'inline', 'register', 'restrict', 'return',
      'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'volatile',
      'while', 'enum', 'const', 'constexpr', 'class', 'namespace', 'template',
      'public', 'private', 'protected', 'friend', 'virtual', 'override',
      'final', 'operator', 'delete', 'new', 'this', 'using', 'typename',
      'decltype', 'noexcept', 'explicit', 'mutable', 'try', 'catch', 'throw',
    ]),
    types: wordSet([
      'int', 'char', 'float', 'double', 'long', 'short', 'bool', 'void',
      'unsigned', 'signed', 'size_t', 'string', 'vector', 'map', 'set',
      'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t',
      'int32_t', 'int64_t',
    ]),
    constants: wordSet(['true', 'false', 'NULL', 'nullptr']),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'"],
    python: false,
  },
  java: {
    keywords: wordSet([
      'class', 'interface', 'enum', 'extends', 'implements', 'public',
      'private', 'protected', 'static', 'final', 'abstract', 'synchronized',
      'volatile', 'transient', 'native', 'return', 'if', 'else', 'for',
      'while', 'do', 'switch', 'case', 'break', 'continue', 'try', 'catch',
      'finally', 'throw', 'new', 'this', 'super', 'instanceof', 'import',
      'package', 'const', 'assert', 'goto', 'record', 'sealed', 'permits',
      'yield', 'var', 'when',
    ]),
    types: wordSet([
      'boolean', 'byte', 'char', 'short', 'int', 'long', 'float', 'double',
      'void', 'String', 'Object', 'Integer', 'Long', 'Double', 'Float',
      'Boolean', 'Byte', 'Character', 'List', 'Map', 'Set', 'ArrayList',
    ]),
    constants: wordSet(['true', 'false', 'null']),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'"],
    python: false,
  },
  rust: {
    keywords: wordSet([
      'fn', 'let', 'mut', 'const', 'static', 'async', 'await', 'return',
      'match', 'if', 'else', 'for', 'while', 'loop', 'break', 'continue',
      'struct', 'enum', 'trait', 'impl', 'pub', 'use', 'mod', 'crate', 'where',
      'type', 'dyn', 'move', 'self', 'super', 'unsafe', 'extern', 'as',
      'in', 'ref', 'mutability', 'macro',
    ]),
    types: wordSet([
      'i8', 'i16', 'i32', 'i64', 'isize', 'u8', 'u16', 'u32', 'u64', 'usize',
      'f32', 'f64', 'bool', 'char', 'str', 'String', 'Vec', 'Option', 'Result',
      'Box', 'usize', 'isize',
    ]),
    constants: wordSet(['true', 'false', 'None']),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'"],
    rust: true,
    nestedBlockComments: true,
    python: false,
  },
  go: {
    keywords: wordSet([
      'package', 'func', 'var', 'const', 'type', 'struct', 'interface',
      'return', 'if', 'else', 'for', 'switch', 'case', 'break', 'continue',
      'defer', 'go', 'select', 'range', 'chan', 'import', 'map',
      'fallthrough', 'goto',
    ]),
    types: wordSet([
      'int', 'int8', 'int16', 'int32', 'int64', 'uint', 'uint8', 'uint16',
      'uint32', 'uint64', 'float32', 'float64', 'bool', 'string', 'byte',
      'rune', 'complex64', 'complex128', 'error', 'any',
    ]),
    constants: wordSet(['true', 'false', 'nil']),
    lineComments: ['//'],
    blockComments: true,
    quotes: ['"', "'"],
    python: false,
  },
}

const AUTO_DETECTION_HINTS: Record<string, Array<[RegExp, number]>> = {
  javascript: [
    [/\b(?:const|let|var)\b/g, 3],
    [/=>/g, 3],
    [/console\./g, 3],
    [/\.log\s*\(/g, 2],
    [/\b(?:async|await)\b/g, 1],
  ],
  typescript: [
    [/\b(?:interface|type|enum|namespace)\b/g, 4],
    [/\b:\s*(?:string|number|boolean|void|any|unknown|never)\b/g, 4],
    [/readonly|satisfies|as\s+[A-Za-z_]/g, 2],
  ],
  python: [
    [/\bdef\s+/g, 4],
    [/print\s*\(/g, 3],
    [/\b(?:elif|lambda|yield|nonlocal)\b/g, 2],
    [/^\s*import\s+/g, 1],
  ],
  c: [
    [/#include/g, 3],
    [/\b(?:printf|scanf|malloc|free)\b/g, 3],
    [/int\s+main/g, 4],
    [/\b(?:struct|typedef)\b/g, 1],
  ],
  cpp: [
    [/std::/g, 4],
    [/cout\b|cin\b/g, 3],
    [/#include\s*<(?:iostream|vector|string|map|algorithm)>/g, 3],
    [/\b(?:template|namespace)\b/g, 2],
  ],
  java: [
    [/public\s+class/g, 4],
    [/System\.out/g, 3],
    [/import\s+java/g, 2],
    [/#include/g, 0],
  ],
  rust: [
    [/\bfn\s+/g, 4],
    [/println!\s*\(/g, 3],
    [/\blet\s+mut\b/g, 2],
    [/\.unwrap\s*\(/g, 1],
  ],
  go: [
    [/^package\s+/g, 3],
    [/\bfunc\s+/g, 4],
    [/fmt\./g, 3],
    [/:=/g, 2],
  ],
}

export function detectLanguage(code: string): string {
  if (!code.trim()) return 'javascript'

  const words = code.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? []
  let bestLanguage = 'javascript'
  let bestScore = 0

  for (const language of LANGUAGES) {
    const def = LANGUAGE_DEFINITIONS[language]
    let score = 0

    for (const word of words) {
      if (def.keywords.has(word)) score += 2
      else if (def.types.has(word)) score += 1
      else if (def.constants.has(word)) score += 0.5
    }

    for (const [pattern, weight] of AUTO_DETECTION_HINTS[language]) {
      score += pattern.test(code) ? weight : 0
    }

    // JavaScript and TypeScript share a keyword set. Prefer TypeScript only
    // when its own distinctive syntax appears; otherwise prefer JS.
    if (score > bestScore) {
      bestScore = score
      bestLanguage = language
    }
  }

  return bestLanguage
}

/**
 * Find all supported environments and their content positions.
 * Only verbatim and listings environments are transformed into coloured
 * decorations; no LaTeX source rewrite is performed.
 */
export function findCodeBlocks(text: string): CodeBlock[] {
  const blocks: CodeBlock[] = []
  const startRegex = /\\begin\{([^}]+)\}/g
  let skipUntil = 0

  while (true) {
    const match = startRegex.exec(text)
    if (!match) break
    const startIndex = match.index
    if (startIndex < skipUntil) continue

    const environment = match[1]
    if (!SUPPORTED_ENVIRONMENTS.includes(environment)) continue

    const beginEnd = startIndex + match[0].length
    const endMarker = `\\end{${environment}}`
    const endStart = text.indexOf(endMarker, beginEnd)
    if (endStart < 0) continue // unclosed environment: do not decorate it
    skipUntil = endStart + endMarker.length

    let contentStart = beginEnd
    let languageOption: string | null = null

    if (environment === 'lstlisting' && text[contentStart] === '[') {
      const closeBracket = text.indexOf(']', contentStart + 1)
      if (closeBracket >= 0 && closeBracket < endStart) {
        const optionText = text.slice(contentStart + 1, closeBracket)
        const languageMatch = optionText.match(
          /(?:^|[,;\s])language\s*=\s*\{?([^,;\s}]+)\}?/i
        )
        languageOption = languageMatch ? languageMatch[1] : null
        contentStart = closeBracket + 1
      }
    }

    const contentEnd = endStart
    blocks.push({
      environment,
      beginStart: startIndex,
      contentStart,
      contentEnd,
      content: text.slice(contentStart, contentEnd),
      languageOption,
    })
  }

  return blocks
}

export function resolveLanguageForBlock(
  block: CodeBlock,
  settings: SourceColorSettings
): string {
  // Explicit lstlisting language option wins over a global setting.
  const optionLanguage = normalizeLanguage(block.languageOption)
  if (optionLanguage) return optionLanguage

  if (settings.language !== 'auto') {
    const configured = normalizeLanguage(settings.language)
    if (configured) return configured
  }

  return detectLanguage(block.content)
}

type ScanResult = TokenSpan

function isIdentifierStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch)
}

function isIdentifierPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch)
}

function scanString(code: string, start: number, quote: string, def: LanguageDefinition): number {
  const triple = def.python && (quote === '"' || quote === "'");
  if (triple && code.slice(start, start + 3) === quote.repeat(3)) {
    const closing = code.indexOf(quote.repeat(3), start + 3);
    return closing >= 0 ? closing + 3 : code.length;
  }

  let index = start + 1;
  while (index < code.length) {
    const ch = code[index];
    if (ch === '\\') {
      index += 2;
      continue;
    }
    if (ch === quote) return index + 1;
    index += 1;
  }
  return code.length;
}

/** Rust apostrophe: only consume real char literals; lifetimes ('a) stay plain. */
function scanRustCharLiteral(code: string, start: number): number | null {
  const next = code[start + 1];
  if (!next || next === '\n' || next === '\r') return null;

  if (next === '\\') {
    let i = start + 1;
    const limit = Math.min(code.length, start + 24);
    while (i < limit) {
      const ch = code[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === "'" && i > start + 1) return i + 1;
      if (ch === '\n' || ch === '\r') return null;
      i += 1;
    }
    return null;
  }

  if (code[start + 2] === "'") return start + 3;
  return null;
}

function scanBlockComment(code: string, start: number, nested: boolean): number {
  if (!nested) {
    const close = code.indexOf('*/', start + 2);
    return close >= 0 ? close + 2 : code.length;
  }
  let i = start + 2;
  let depth = 1;
  while (i < code.length) {
    if (code.startsWith('/*', i)) {
      depth += 1;
      i += 2;
    } else if (code.startsWith('*/', i)) {
      depth -= 1;
      i += 2;
      if (depth === 0) return i;
    } else {
      i += 1;
    }
  }
  return code.length;
}

const NUMBER_PATTERN =
  /^(?:0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*|\d(?:_?\d)*(?:\.\d(?:_?\d)*)?(?:[eE][+\-]?\d(?:_?\d)*)?|\.\d(?:_?\d)*(?:[eE][+\-]?\d(?:_?\d)*)?)/

const NUMBER_SUFFIX_PATTERNS: Record<string, RegExp> = {
  c: /^[uUlLfFdD]+/,
  cpp: /^[uUlLfFdD]+/,
  java: /^[lLfFdD]/,
  javascript: /^n/,
  typescript: /^n/,
  python: /^[jJ]/,
  rust: /^(?:i8|i16|i32|i64|i128|isize|u8|u16|u32|u64|u128|usize|f32|f64)/,
  go: /^i/,
}

function scanNumber(code: string, start: number, language: string): number | null {
  const ch = code[start];
  if (!/[0-9.]/.test(ch)) return null;
  if (ch === '.' && !/[0-9]/.test(code[start + 1] ?? '')) return null;

  const match = code.slice(start).match(NUMBER_PATTERN);
  if (!match) return null;

  let end = start + match[0].length;
  const suffix = NUMBER_SUFFIX_PATTERNS[language];
  if (suffix) {
    const suffixMatch = code.slice(end).match(suffix);
    if (suffixMatch) end += suffixMatch[0].length;
  }
  return end;
}

const REGEX_PREVIOUS_CHARS = new Set([
  '=', '(', '[', '{', ',', ';', ':', '!', '?', '|', '&', '+', '-', '*', '%', '<', '>', '~', '^',
])
const REGEX_PREVIOUS_KEYWORDS = new Set([
  'return', 'case', 'throw', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete',
  'void', 'else', 'do', 'yield', 'await',
])

function canStartRegex(code: string, index: number): boolean {
  let i = index - 1;
  while (i >= 0 && /\s/.test(code[i])) i -= 1;
  if (i < 0) return true;
  const ch = code[i];
  if (REGEX_PREVIOUS_CHARS.has(ch)) return true;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = i;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(code[start])) start -= 1;
    return REGEX_PREVIOUS_KEYWORDS.has(code.slice(start + 1, i + 1));
  }
  return false;
}

function scanRegexLiteral(code: string, start: number): number | null {
  let i = start + 1;
  let inClass = false;
  while (i < code.length) {
    const ch = code[i];
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) {
      let end = i + 1;
      while (end < code.length && /[a-z]/i.test(code[end])) end += 1;
      return end;
    }
    i += 1;
  }
  return null;
}

function skipWhitespace(code: string, index: number): number {
  let i = index;
  while (i < code.length && /\s/.test(code[i])) i += 1;
  return i;
}

/** JS/TS arrow-function binding: `const add = (...) =>` / `const add = x =>`. */
function isArrowFunctionBinding(code: string, index: number): boolean {
  let i = skipWhitespace(code, index);
  if (code[i] !== '=') return false;
  i = skipWhitespace(code, i + 1);

  if (
    code.startsWith('async', i) &&
    !isIdentifierPart(code[i + 5] ?? '')
  ) {
    i = skipWhitespace(code, i + 5);
  }

  if (
    code.startsWith('function', i) &&
    !isIdentifierPart(code[i + 8] ?? '')
  ) {
    return true;
  }

  if (code[i] === '(') {
    let depth = 0;
    while (i < code.length) {
      const ch = code[i];
      if (ch === '(') {
        depth += 1;
        i += 1;
      } else if (ch === ')') {
        depth -= 1;
        i += 1;
        if (depth === 0) break;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        i += 1;
        while (i < code.length) {
          if (code[i] === '\\') i += 2;
          else if (code[i] === quote) { i += 1; break; }
          else i += 1;
        }
      } else {
        i += 1;
      }
    }
    if (depth !== 0) return false;
  } else if (isIdentifierStart(code[i] ?? '')) {
    i += 1;
    while (i < code.length && isIdentifierPart(code[i])) i += 1;
  } else {
    return false;
  }

  i = skipWhitespace(code, i);
  return code.startsWith('=>', i);
}

const TYPE_DECLARATION_KEYWORDS = new Set([
  'class', 'struct', 'interface', 'enum', 'trait', 'type', 'record',
])
const FUNCTION_DEFINITION_KEYWORDS = new Set(['function', 'def', 'fn', 'func'])
const ARROW_BINDING_KEYWORDS = new Set(['const', 'let', 'var'])
const NEW_TYPE_LANGUAGES = new Set(['javascript', 'typescript', 'java', 'cpp'])

export function tokenizeCode(code: string, language: string): ScanResult[] {
  const def = LANGUAGE_DEFINITIONS[language] ?? LANGUAGE_DEFINITIONS.javascript
  const spans: ScanResult[] = []
  let index = 0
  let lastToken: { value: string; kind: SyntaxKind | null } | null = null

  while (index < code.length) {
    const ch = code[index];

    // Block comments (Rust supports nested /* */)
    if (def.blockComments && ch === '/' && code[index + 1] === '*') {
      const end = scanBlockComment(code, index, Boolean(def.nestedBlockComments));
      spans.push({ from: index, to: end, kind: 'comment' });
      index = end;
      continue;
    }

    // Line comments
    const lineComment = def.lineComments.find(prefix =>
      code.startsWith(prefix, index)
    );
    if (lineComment) {
      let end = index + lineComment.length;
      while (end < code.length && code[end] !== '\n' && code[end] !== '\r') {
        end += 1;
      }
      spans.push({ from: index, to: end, kind: 'comment' });
      index = end;
      continue;
    }

    // String / char literals
    if (def.quotes.includes(ch)) {
      let end: number | null;
      if (def.rust && ch === "'") {
        end = scanRustCharLiteral(code, index);
      } else {
        end = scanString(code, index, ch, def);
      }
      if (end != null) {
        spans.push({ from: index, to: end, kind: 'string' });
        index = end;
        continue;
      }
    }

    // JavaScript/TypeScript regex literal (not division slash)
    if (
      (language === 'javascript' || language === 'typescript') &&
      ch === '/' &&
      canStartRegex(code, index)
    ) {
      const end = scanRegexLiteral(code, index);
      if (end != null) {
        spans.push({ from: index, to: end, kind: 'string' });
        index = end;
        continue;
      }
    }

    // Numeric literal including language-specific suffix
    const numEnd = scanNumber(code, index, language);
    if (numEnd != null) {
      spans.push({ from: index, to: numEnd, kind: 'number' });
      index = numEnd;
      continue;
    }

    // Identifiers
    if (isIdentifierStart(ch)) {
      let end = index + 1;
      while (end < code.length && isIdentifierPart(code[end])) {
        end += 1;
      }
      const token = code.slice(index, end);
      let kind: SyntaxKind | null = null;

      if (def.constants.has(token)) kind = 'constant';
      else if (def.keywords.has(token)) kind = 'keyword';
      else if (def.types.has(token)) kind = 'type';

      if (!kind) {
        if (
          lastToken?.kind === 'keyword' &&
          (lastToken.value === 'new' && NEW_TYPE_LANGUAGES.has(language) ||
            TYPE_DECLARATION_KEYWORDS.has(lastToken.value))
        ) {
          kind = 'type';
        } else {
          const next = skipWhitespace(code, end);
          const nextChar = code[next] ?? '';
          const arrowBinding =
            (language === 'javascript' || language === 'typescript') &&
            lastToken?.kind === 'keyword' &&
            ARROW_BINDING_KEYWORDS.has(lastToken.value) &&
            isArrowFunctionBinding(code, end);

          if (
            arrowBinding ||
            (lastToken?.kind === 'keyword' &&
              FUNCTION_DEFINITION_KEYWORDS.has(lastToken.value)) ||
            nextChar === '(' ||
            (def.rust && nextChar === '!')
          ) {
            kind = 'function';
          }
        }
      }

      if (kind) {
        spans.push({ from: index, to: end, kind });
      }
      lastToken = { value: token, kind };
      index = end;
      continue;
    }

    index += 1;
  }

  return spans;
}

/**
 * Produce absolute token ranges inside the LaTeX document for all supported
 * source-code environments. Existing blocks are automatically included; the
 * settings only change palette / language / enabled state.
 */
export function collectHighlightSpans(
  text: string,
  settings: SourceColorSettings
): HighlightSpan[] {
  if (!settings.enabled) return []
  const spans: HighlightSpan[] = []

  for (const block of findCodeBlocks(text)) {
    if (!block.content.trim()) continue
    const language = resolveLanguageForBlock(block, settings)
    const relative = tokenizeCode(block.content, language)
    for (const token of relative) {
      spans.push({
        from: block.contentStart + token.from,
        to: block.contentStart + token.to,
        kind: token.kind,
      });
    }
  }
  return spans
}

const PACKAGE_PREAMBLE_LINES = [
  '\\usepackage{listings}',
  '\\usepackage{xcolor}',
]
const CONFIG_PREAMBLE_LINES = [
  // escape markers: (*@ ... @*)
  '\\lstset{escapeinside={(*@}{@*)}}',
  // listings' built-in styles are disabled; our escaped commands own the colours.
  '\\lstset{keywordstyle=, commentstyle=, stringstyle=, numberstyle=}',
]
const PREAMBLE_BEGIN_MARKER = '% source-color: preamble-begin\n'
const PREAMBLE_END_MARKER = '% source-color: preamble-end\n'

export function decodeTexText(escaped: string): string {
  const macros = [
    ['\\textdollar{}', '$'],
    ['\\textbraceleft{}', '{'],
    ['\\textbraceright{}', '}'],
    ['\\textbackslash{}', '\\'],
    ['\\textasciicircum{}', '^'],
    ['\\textasciitilde{}', '~'],
  ]
  let out = ''
  let i = 0
  while (i < escaped.length) {
    const macro = macros.find(([text, replacement]) => escaped.startsWith(text, i))
    if (macro) {
      out += macro[1]
      i += macro[0].length
      continue
    }
    if (escaped[i] === '\\' && i + 1 < escaped.length &&
      ['%', '_', '#', '&'].includes(escaped[i + 1])) {
      out += escaped[i + 1]
      i += 2
      continue
    }
    out += escaped[i]
    i += 1
  }
  return out
}

/**
 * Strip our previously emitted escape wrappers, returning the raw source text
 * so repeated applications re-color the same tokens instead of nesting commands.
 */
export function unwrapColoredContent(content: string): string {
  const prefix = '\\textcolor[HTML]{'
  let out = ''
  let cursor = 0

  while (cursor < content.length) {
    const start = content.indexOf('(*@', cursor)
    if (start < 0) {
      out += content.slice(cursor)
      break
    }
    const close = content.indexOf('@*)', start + 3)
    if (close < 0) {
      out += content.slice(cursor)
      break
    }

    out += content.slice(cursor, start)
    const inner = content.slice(start + 3, close)

    if (!inner.startsWith(prefix)) {
      // Keep non-SourceColor escape markers untouched.
      out += content.slice(start, close + 3)
      cursor = close + 3
      continue
    }

    const hexEnd = inner.indexOf('}', prefix.length)
    if (hexEnd < 0) {
      out += content.slice(start, close + 3)
      cursor = close + 3
      continue
    }

    const escapedText = inner.slice(hexEnd + 2, inner.length - 1)
    out += decodeTexText(escapedText)
    cursor = close + 3
  }
  return out
}

/**
 * Escape raw source text so it can be placed inside an escaped listings command
 * (\textcolor{...}{...}) in LaTeX text mode.
 */
export function escapeTexText(value: string): string {
  let escaped = ''
  for (const ch of value) {
    switch (ch) {
      case '%': escaped += '\\%'; break
      case '#': escaped += '\\#'; break
      case '$': escaped += '\\textdollar{}'; break
      case '_': escaped += '\\_'; break
      case '&': escaped += '\\&'; break
      case '{': escaped += '\\textbraceleft{}'; break
      case '}': escaped += '\\textbraceright{}'; break
      case '\\': escaped += '\\textbackslash{}'; break
      case '^': escaped += '\\textasciicircum{}'; break
      case '~': escaped += '\\textasciitilde{}'; break
      default: escaped += ch
    }
  }
  return escaped
}

function hexColorForHtmlModel(color: string): string {
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) return trimmed.slice(1);
  return trimmed;
}

function transformBlockContent(
  content: string,
  spans: TokenSpan[],
  palette: Palette
): string {
  let out = ''
  let cursor = 0

  for (const span of spans) {
    out += content.slice(cursor, span.from)
    const token = content.slice(span.from, span.to);
    const hex = hexColorForHtmlModel(palette[span.kind]);
    const lineParts = token.split('\n');

    for (let i = 0; i < lineParts.length; i += 1) {
      const part = lineParts[i]
      if (part) {
        out += `(*@\\textcolor[HTML]{${hex}}{${escapeTexText(part)}}@*)`
      }
      if (i < lineParts.length - 1) out += '\n'
    }
    cursor = span.to
  }

  out += content.slice(cursor)
  return out
}

/**
 * Rewrite existing verbatim / lstlisting code blocks into listings environments
 * with per-token \textcolor commands enclosed by listings escape markers.
 *
 * Existing verbatim-like environments are converted to lstlisting. The preamble
 * gains listings + xcolor and the escape/style configuration.
 */
export function rewriteTexSource(
  text: string,
  settings: SourceColorSettings
): RewriteResult {
  if (!settings.enabled) {
    return { text, transformedBlocks: 0, preambleInserted: false }
  }

  const blocks = findCodeBlocks(text)
  if (!blocks.length) {
    return { text, transformedBlocks: 0, preambleInserted: false }
  }

  let rewritten = text

  // Replace blocks from the end backwards so original offsets stay valid.
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    const rawContent = unwrapColoredContent(block.content)
    const rawBlock = { ...block, content: rawContent };

    const language = resolveLanguageForBlock(rawBlock, settings)
    const spans = tokenizeCode(rawContent, language)
    const transformedContent =
      transformBlockContent(rawContent, spans, settings.palette)

    const originalEndMarker = `\\end{${block.environment}}`
    const endOffset = block.contentEnd + originalEndMarker.length;

    // Preserve an existing lstlisting begin (including its optional argument);
    // convert verbatim-like environments to lstlisting and record the original
    // environment in a tiny comment so "色を消す" can restore it.
    const newBegin =
      block.environment === 'lstlisting'
        ? text.slice(block.beginStart, block.contentStart)
        : `% source-color: orig-env=${block.environment}\n\\begin{lstlisting}`;

    const replacement =
      newBegin + transformedContent + '\\end{lstlisting}';

    rewritten =
      rewritten.slice(0, block.beginStart) +
      replacement +
      rewritten.slice(endOffset);
  }

  const docBeginIndex = rewritten.indexOf('\\begin{document}');
  const preambleRegion = docBeginIndex >= 0 ? rewritten.slice(0, docBeginIndex) : rewritten;
  // Packages are persistent: add them only when missing and never remove or
  // duplicate them on later apply/remove operations.
  const missingPackages = PACKAGE_PREAMBLE_LINES.filter(
    line => !preambleRegion.includes(line)
  );
  // lstset config is added/removed with the colour commands.
  const missingConfig = CONFIG_PREAMBLE_LINES.filter(
    line => !preambleRegion.includes(line)
  );
  const preambleInserted = missingPackages.length > 0 || missingConfig.length > 0;

  if (preambleInserted) {
    const insertionPoint = docBeginIndex >= 0 ? docBeginIndex : 0;
    let preambleBlock = '';
    if (missingPackages.length > 0) {
      preambleBlock += missingPackages.join('\n') + '\n';
    }
    if (missingConfig.length > 0) {
      preambleBlock +=
        PREAMBLE_BEGIN_MARKER +
        missingConfig.join('\n') + '\n' +
        PREAMBLE_END_MARKER;
    }
    rewritten =
      rewritten.slice(0, insertionPoint) +
      preambleBlock +
      rewritten.slice(insertionPoint);
  }

  return {
    text: rewritten,
    transformedBlocks: blocks.length,
    preambleInserted,
  };
}

const ORIGINAL_ENV_MARKER_RE = /% source-color: orig-env=([A-Za-z*]+)\n$/

function stripTrailingPreambleLines(text: string): { text: string; removed: boolean } {
  const docBeginIndex = text.indexOf('\\begin{document}');
  if (docBeginIndex < 0) return { text, removed: false };

  let prefix = text.slice(0, docBeginIndex);
  const markerPattern = /% source-color: preamble-begin\n([\s\S]*?)% source-color: preamble-end\n/;
  if (markerPattern.test(prefix)) {
    // Preserve persistent \usepackage lines; remove only lstset config and markers.
    prefix = prefix.replace(markerPattern, (_match, inner: string) => {
      const kept = inner
        .split('\n')
        .filter(line => PACKAGE_PREAMBLE_LINES.includes(line.trim()));
      return kept.length ? kept.join('\n') + '\n' : '';
    });
    return { text: prefix + text.slice(docBeginIndex), removed: true };
  }

  let removed = false;

  while (true) {
    let end = prefix.length;
    while (end > 0 && prefix[end - 1] === '\n') end -= 1;
    if (end === 0) break;
    const newline = prefix.lastIndexOf('\n', end - 1);
    const start = newline >= 0 ? newline + 1 : 0;
    const line = prefix.slice(start, end);
    // \usepackage additions are persistent; stop at packages.
    if (PACKAGE_PREAMBLE_LINES.includes(line)) break;
    if (!CONFIG_PREAMBLE_LINES.includes(line)) break;
    prefix = prefix.slice(0, start);
    removed = true;
  }

  return { text: prefix + text.slice(docBeginIndex), removed };
}

/**
 * Remove SourceColor additions:
 *  - unwrap every `(*@\textcolor[HTML]{...}{...}@*)` back to raw source text
 *  - restore verbatim-like environments recorded by the apply marker
 *  - strip trailing preamble lines (`\usepackage{listings}` / `xcolor` / `lstset`)
 *    that were appended immediately before `\begin{document}`.
 */
export function removeSourceColor(text: string): RemoveResult {
  let result = text
  const blocks = findCodeBlocks(text)
  let removedBlocks = 0

  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    const before = text.slice(0, block.beginStart);
    const markerMatch = before.match(ORIGINAL_ENV_MARKER_RE);
    const rawContent = unwrapColoredContent(block.content);
    const changed = rawContent !== block.content;

    if (!changed && !markerMatch) continue;

    const originalEndMarker = `\\end{${block.environment}}`
    const endOffset = block.contentEnd + originalEndMarker.length;

    if (markerMatch) {
      const originalEnvironment = markerMatch[1];
      const markerStart = block.beginStart - markerMatch[0].length;
      const replacement =
        `\\begin{${originalEnvironment}}` +
        rawContent +
        `\\end{${originalEnvironment}}`;
      result =
        result.slice(0, markerStart) +
        replacement +
        result.slice(endOffset);
    } else {
      const preservedBegin = text.slice(block.beginStart, block.contentStart);
      const replacement =
        preservedBegin + rawContent + `\\end{${block.environment}}`;
      result =
        result.slice(0, block.beginStart) +
        replacement +
        result.slice(endOffset);
    }
    removedBlocks += 1
  }

  const stripped = stripTrailingPreambleLines(result)
  return {
    text: stripped.text,
    removedBlocks,
    preambleRemoved: stripped.removed,
  }
}

export const DEFAULT_SETTINGS: SourceColorSettings = {
  enabled: true,
  language: 'auto',
  theme: THEMES[0].id,
  palette: { ...THEMES[0].palette },
}

function paletteForTheme(themeId: string): Palette {
  const theme = THEMES.find(t => t.id === themeId) ?? THEMES[0]
  return { ...theme.palette }
}

function normalizeSettings(raw: unknown): SourceColorSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS }

  const source = raw as Partial<SourceColorSettings>
  const themeId = THEMES.some(t => t.id === source.theme) ? source.theme! : THEMES[0].id;
  const palette = paletteForTheme(themeId);

  if (source.palette && typeof source.palette === 'object') {
    for (const kind of SYNTAX_KINDS) {
      const value = (source.palette as Partial<Palette>)[kind];
      if (typeof value === 'string' && value.trim()) {
        palette[kind] = value.trim();
      }
    }
  }

  const language = source.language === 'auto' ||
    LANGUAGES.includes(source.language ?? '')
    ? source.language ?? 'auto'
    : 'auto';

  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : true,
    language,
    theme: themeId,
    palette,
  };
}

const STORAGE_KEY = 'overleaf-source-color-settings'

export function readSourceColorSettings(): SourceColorSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSourceColorSettings(
  settings: SourceColorSettings
): SourceColorSettings {
  const normalized = normalizeSettings(settings);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // localStorage unavailable; keep settings in current editor only.
    }
  }
  applyPaletteVariables(normalized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('editor:source-color-settings-change'));
  }
  return normalized;
}

export function applyPaletteVariables(settings: SourceColorSettings): void {
  if (typeof document === 'undefined') return;
  for (const kind of SYNTAX_KINDS) {
    document.documentElement.style.setProperty(
      CSS_VARIABLES[kind],
      settings.palette[kind]
    );
  }
}

export function themePalette(themeId: string): Palette {
  return paletteForTheme(themeId);
}
