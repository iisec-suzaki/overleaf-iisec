export type LatexDiffOptions = {
  style: string
  extraArgs: string
}

export const DEFAULT_LATEXDIFF_OPTIONS: LatexDiffOptions = {
  style: 'CFONT',
  // 既定は削除文を省略: \fbox{\parbox{...}} のような入れ子ブロックで
  // 旧版・新版の parbox が二重になって枠内が崩れるのを防ぐ。
  extraArgs: '--no-del',
}

export const LATEXDIFF_STYLE_OPTIONS = [
  { value: 'UNDERLINE', label: '波下線（日本語長文で崩れやすい）' },
  { value: 'CFONT', label: '色のみ・波下線なし（既定）' },
  { value: 'BOLD', label: '追加を太字・削除非表示' },
  { value: 'CTRADITIONAL', label: '青＋赤脚注' },
  { value: 'TRADITIONAL', label: '色なし＋脚注' },
  { value: 'CCHANGEBAR', label: '色＋変更バー' },
  { value: 'CHANGEBAR', label: '変更バーのみ' },
  { value: 'FONTSTRIKE', label: 'サンセリフ＋取り消し線' },
  { value: 'CFONTCHBAR', label: '色＋文字＋変更バー' },
  { value: 'CULINECHBAR', label: '波下線＋変更バー' },
  { value: 'PDFCOMMENT', label: 'PDFコメント注釈' },
  { value: 'INVISIBLE', label: '変更を表示しない' },
  { value: 'LUAUNDERLINE', label: 'Lua下線（要 LuaLaTeX）' },
]

function storageKey(projectId: string) {
  return `latexdiff-options.v3.${projectId}`
}

/** ブラウザの localStorage からこのプロジェクトの表示設定を読み込みます。 */
export function loadLatexDiffOptions(projectId: string): LatexDiffOptions {
  try {
    const raw = window.localStorage.getItem(storageKey(projectId))
    if (!raw) return DEFAULT_LATEXDIFF_OPTIONS
    const parsed = JSON.parse(raw) as Partial<LatexDiffOptions> | null
    const style =
      typeof parsed?.style === 'string' &&
      LATEXDIFF_STYLE_OPTIONS.some(option => option.value === parsed.style)
        ? parsed.style
        : DEFAULT_LATEXDIFF_OPTIONS.style
    const extraArgs =
      typeof parsed?.extraArgs === 'string' ? parsed.extraArgs : ''
    return { style, extraArgs }
  } catch {
    return DEFAULT_LATEXDIFF_OPTIONS
  }
}

/** 生成時に適用する表示設定を localStorage へ保存します。 */
export function saveLatexDiffOptions(
  projectId: string,
  options: LatexDiffOptions
) {
  try {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(options))
  } catch {
    // localStorage が使えない環境ではメモリ上の設定のみで動かします。
  }
}
