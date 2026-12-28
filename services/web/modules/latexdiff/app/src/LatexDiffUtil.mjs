/**
 * latexdiff モジュールの純粋ヘルパです（issue #22）。
 * ユーザー入力の検証に使います。
 */

/** Overleaf のプロジェクト ID（Mongo ObjectId の 16 進 24 桁）のみ許します。 */
export function isProjectId(value) {
  return typeof value === 'string' && /^[0-9a-f]{24}$/.test(value)
}

/** ジョブ ID（ランダムな 16 進 32 桁）の形式検証。 */
export function isJobId(value) {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value)
}

/**
 * ユーザー入力の Git ref（タグ名・ブランチ名・SHA 断片）の事前検証です。
 * 実行前にこれで絞り、さらに `git rev-parse --verify` で完全 SHA に解決した
 * ものだけを使います（issue #22 実装メモ「ref をそのままシェル展開しない」）。
 */
export function isPlausibleRef(ref) {
  if (typeof ref !== 'string') {
    return false
  }
  // 先頭 - は git オプション注入防止のため禁止、.. は履歴範囲表記のため禁止。
  if (
    ref.startsWith('-') ||
    ref.includes('..') ||
    ref.includes('//') ||
    ref.includes('@{')
  ) {
    return false
  }
  // 「ref から先が作業ツリーのパス」表記（refs:HEAD など）も禁止。
  if (
    ref.includes(':') ||
    ref.includes('?') ||
    ref.includes('*') ||
    ref.includes('^') ||
    ref.includes('~')
  ) {
    return false
  }
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(ref)
}

/** 対象ファイル名の検証。「.tex 末尾・相対パス・.. と絶対パス・先頭 - を拒否」。 */
export function isSafeTexPath(path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 200) {
    return false
  }
  if (/\p{Cc}/u.test(path) || path.startsWith('-') || path.startsWith('/')) {
    return false
  }
  if (path.includes('..') || path.includes('\\')) {
    return false
  }
  return /\.tex$/i.test(path)
}

/**
 * アーカイブへ入れるプロジェクト内相対パスの検証（.tex に限らず、画像・bib・
 * sty などコンパイルに必要な全ファイルを対象）。絶対パス・`..`・制御文字・
 * `.` / 空のセグメントを拒否します。
 */
export function isSafeProjectPath(path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 1000) {
    return false
  }
  if (/\p{Cc}/u.test(path) || path.startsWith('/') || path.includes('\\')) {
    return false
  }
  const parts = path.split('/')
  return parts.every(part => part !== '' && part !== '.' && part !== '..')
}

/**
 * Overleaf 履歴の参照（`latest` または `v123` / `123` の版番号）を解析します。
 * 形式が合わない場合は null を返します。
 */
export function parseHistoryRef(ref) {
  if (typeof ref !== 'string') return null
  const value = ref.trim()
  if (value === 'latest') return { kind: 'latest' }
  const match = /^v?(\d{1,9})$/.exec(value)
  if (!match) return null
  const version = Number(match[1])
  if (!Number.isSafeInteger(version) || version < 0) return null
  return { kind: 'version', version }
}

/** 解決済み履歴 ID（`v123`）から版番号を取り出します。 */
export function parseHistoryId(id) {
  const match = /^v(\d{1,9})$/.exec(String(id ?? ''))
  if (!match) return null
  const version = Number(match[1])
  return Number.isSafeInteger(version) && version >= 0 ? version : null
}

/**
 * 差分結果の別名を正規化します。日本語を含む任意の 1 行文字列を最大 120
 * 文字（コードポイント単位）で保持し、制御文字・改行を空白にします。
 */
export function normalizeResultName(value) {
  if (typeof value !== 'string') return ''
  const text = value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  return Array.from(text).slice(0, 120).join('').trim()
}

/** latexdiff `--type` の markup style 一覧（ヘルプ記載の全種）。 */
export const MARKUP_STYLES = [
  'UNDERLINE',
  'CTRADITIONAL',
  'TRADITIONAL',
  'CFONT',
  'FONTSTRIKE',
  'INVISIBLE',
  'CHANGEBAR',
  'CCHANGEBAR',
  'CULINECHBAR',
  'CFONTCHBAR',
  'BOLD',
  'PDFCOMMENT',
  'LUAUNDERLINE',
]

/** `style` を検証・正規化します。未指定は既定の UNDERLINE にします。 */
export function normalizeMarkupStyle(value) {
  if (value === undefined || value === null || value === '') return 'UNDERLINE'
  if (typeof value !== 'string') return null
  const style = value.trim().toUpperCase()
  return MARKUP_STYLES.includes(style) ? style : null
}

const EXTRA_FLAGS = new Set([
  '--no-del',
  '--no-label',
  '--no-links',
  '--allow-spaces',
  '--disable-citation-markup',
  '--disable-auto-mbox',
])

const EXTRA_VALUE_PATTERNS = [
  /^--type=(UNDERLINE|CTRADITIONAL|TRADITIONAL|CFONT|FONTSTRIKE|INVISIBLE|CHANGEBAR|CCHANGEBAR|CULINECHBAR|CFONTCHBAR|BOLD|PDFCOMMENT|LUAUNDERLINE)$/,
  /^--math-markup=(off|whole|coarse|fine|[0-3])$/i,
  /^--graphics-markup=(none|off|new-only|both|[0-2])$/i,
  /^--floattype=(FLOATSAFE|TRADITIONALSAFE|IDENTICAL)$/,
  /^--ignore-macro=[A-Za-z][A-Za-z0-9*+._-]{0,80}$/,
]

/**
 * 追加の latexdiff 引数を空白区切りトークン列へ分解し、安全な既知オプション
 * だけを許可します。パスを読む `--preamble=` 等・シェル注入を防ぎます。
 * 未指定は `[]`、不正なトークンがあれば null。
 */
export function parseExtraArgs(value) {
  if (value === undefined || value === null || value === '') return []
  if (typeof value !== 'string') return null
  const tokens = value.trim().split(/\s+/).filter(Boolean)
  for (const token of tokens) {
    if (EXTRA_FLAGS.has(token)) continue
    if (EXTRA_VALUE_PATTERNS.some(pattern => pattern.test(token))) continue
    return null
  }
  return tokens
}

/** ダウンロードを許可する成果物名（この 3 種以外には job ディレクトリ内も見せない）。 */
export const ARTIFACT_NAMES = ['diff.tex', 'diff.pdf', 'log.txt']

/** 成果物名として安全か（ホワイトリスト一致）。 */
export function isAllowedArtifact(name) {
  return ARTIFACT_NAMES.includes(name)
}

/** 利用可能なコンパイルエンジン一覧（サーバー側の検証用）。 */
export const ENGINES = [
  'auto',
  'pdflatex',
  'platex',
  'uplatex',
  'xelatex',
  'lualatex',
]
