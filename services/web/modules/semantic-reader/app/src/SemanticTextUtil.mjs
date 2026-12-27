/**
 * semantic-reader モジュールの純粋関数です（issue #39）。
 *
 * BibTeX の簡易パース・LaTeX 見出し抽出・LLM JSON の寛容な正規化だけを
 * 担当し、副作用を持ちません（単体テスト対象）。
 */

/**
 * BibTeX テキストからエントリを簡易抽出します。
 * `@type{key, field = {...}, ...}` 形式を走査し、表示に必要な項目だけを返します。
 * 完全な BibTeX 実装ではないため、入れ子の波括弧・引用符文字列・コメント行
 * （% から行末）を扱いますが、@string/@preamble/@comment は無視します。
 */
export function parseBibtex(text) {
  const entries = []
  if (typeof text !== 'string') {
    return entries
  }
  // コメント行を除去（行頭 %）。
  const src = text.replace(/(^|\n)%[^\n]*/g, '$1')
  let i = 0
  while (i < src.length) {
    const at = src.indexOf('@', i)
    if (at === -1) {
      break
    }
    const typeMatch = /^([A-Za-z]+)\s*(\{|\(|\[)/.exec(src.slice(at + 1))
    if (!typeMatch) {
      i = at + 1
      continue
    }
    const type = typeMatch[1].toLowerCase()
    const open = typeMatch[2]
    const close = open === '{' ? '}' : open === '(' ? ')' : ']'
    // エントリ本体をバランス括弧で切り出す（引用符内の括弧は数えない）。
    const bodyStart = at + 1 + typeMatch[0].length
    let j = bodyStart
    let depth = 1
    let inQuote = false
    while (j < src.length) {
      const ch = src[j]
      if (inQuote) {
        if (ch === '"' && src[j - 1] !== '\\') {
          inQuote = false
        }
      } else if (ch === '"') {
        inQuote = true
      } else if (ch === open) {
        depth++
      } else if (ch === close) {
        depth--
        if (depth === 0) {
          break
        }
      }
      j++
    }
    const body = src.slice(bodyStart, j)
    i = j + 1
    if (type === 'comment' || type === 'string' || type === 'preamble') {
      continue
    }
    // key は最初のトップレベルカンマまで。
    const comma = indexOfTopLevelComma(body)
    if (comma === -1) {
      continue
    }
    const key = body.slice(0, comma).trim()
    if (!key) {
      continue
    }
    const fieldsText = body.slice(comma + 1)
    const fields = parseFields(fieldsText)
    entries.push({
      key,
      type,
      title: cleanupValue(fields.title),
      authors: cleanupValue(fields.author),
      year: cleanupValue(fields.year || fields.date),
      venue: cleanupValue(
        fields.journal ||
          fields.booktitle ||
          fields.journaltitle ||
          fields.publisher ||
          ''
      ),
      url: cleanupValue(fields.url || fields.doi || ''),
      doi: cleanupValue(fields.doi),
      abstract: cleanupValue(fields.abstract),
    })
  }
  return entries
}

function indexOfTopLevelComma(s) {
  let depth = 0
  let inQuote = false
  for (let k = 0; k < s.length; k++) {
    const ch = s[k]
    if (inQuote) {
      if (ch === '"' && s[k - 1] !== '\\') {
        inQuote = false
      }
    } else if (ch === '"') {
      inQuote = true
    } else if (ch === '{') {
      depth++
    } else if (ch === '}') {
      depth--
    } else if (ch === ',' && depth === 0) {
      return k
    }
  }
  return -1
}

/** フィールド部をトップレベルカンマで区切り name=value を取り出します。 */
function parseFields(text) {
  const fields = {}
  let k = 0
  while (k < text.length) {
    // 次のトップレベルカンマまでを 1 セグメント。
    let depth = 0
    let inQuote = false
    const start = k
    while (k < text.length) {
      const ch = text[k]
      if (inQuote) {
        if (ch === '"' && text[k - 1] !== '\\') {
          inQuote = false
        }
      } else if (ch === '"') {
        inQuote = true
      } else if (ch === '{') {
        depth++
      } else if (ch === '}') {
        depth--
      } else if (ch === ',' && depth === 0) {
        break
      }
      k++
    }
    const seg = text.slice(start, k).trim()
    k++
    if (!seg) {
      continue
    }
    const eq = seg.indexOf('=')
    if (eq === -1) {
      continue
    }
    const name = seg.slice(0, eq).trim().toLowerCase()
    let value = seg.slice(eq + 1).trim()
    if (value.startsWith('{') && value.endsWith('}')) {
      value = value.slice(1, -1)
    } else if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1)
    }
    fields[name] = value.replace(/\s+/g, ' ').trim()
  }
  return fields
}

function cleanupValue(v) {
  return String(v || '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * LaTeX ソースから見出しを抽出します（目次用）。
 * docsByPath: { 'path/to/file.tex': { lines: [...] } } 形式（getAllDocs の値）。
 * 行頭の % コメントを除いてから \chapter/\section/\subsection/\subsubsection を拾います。
 */
export function parseTexHeadings(docsByPath) {
  const toc = []
  if (!docsByPath) {
    return toc
  }
  const paths = Object.keys(docsByPath).sort()
  for (const path of paths) {
    if (!/\.tex$/i.test(path)) {
      continue
    }
    const value = docsByPath[path]
    const lines = value && Array.isArray(value.lines) ? value.lines : []
    lines.forEach((raw, idx) => {
      // 行コメントを除いた部分から見出しを探します（\% はそのまま残す）。
      const line = String(raw || '').replace(/(^|[^\\])%.*$/, '$1')
      const m =
        /\\(chapter|section|subsection|subsubsection)\*?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*(?:\{[^{}]*\}[^{}]*)?)\}/.exec(
          line
        )
      if (m) {
        toc.push({
          file: path.replace(/^\//, ''),
          line: idx + 1, // 1-orig（CodeMirror の行番号へ）
          level: m[1],
          title: m[2]
            .replace(/\\[a-zA-Z]+\s?/g, '')
            .replace(/[{}]/g, '')
            .replace(/\s+/g, ' ')
            .trim(),
        })
      }
    })
  }
  return toc
}

/**
 * LLM の返答テキストから JSON を寛容に取り出します（構造化出力を無視する
 * バックエンド向けのフォールバック）。失敗は null。
 */
export function extractJsonLoose(text) {
  if (typeof text !== 'string') {
    return null
  }
  // まず素直な JSON として。
  try {
    return JSON.parse(text)
  } catch {
    // コードフェンスや地の文が混ざる場合に、最初の { または [ から対応する閉じまでを拾う。
  }
  const start = text.search(/[{[]/)
  if (start === -1) {
    return null
  }
  const open = text[start]
  const close = open === '{' ? '}' : ']'
  // 素直に末尾から切り出しを試し、ダメなら閉じを探す。
  for (let end = text.length; end > start; end--) {
    if (text[end - 1] !== close) {
      continue
    }
    try {
      return JSON.parse(text.slice(start, end))
    } catch {
      // 一つずつ縮めていく。
    }
  }
  return null
}

const SKIM_LABELS = new Set(['goal', 'method', 'result'])

/**
 * スキミング抽出のモデル出力を検証・正規化します。
 * 期待形式: { items: [{ label: 'goal'|'method'|'result', quote: '...' }] }
 * 不正要素は切り捨て、quote が長すぎるもの・空は除外します。
 */
export function normalizeSkimItems(objOrText, source) {
  const normalized = source?.normalize('NFKC').replace(/\s/g, '')
  const seen = new Set()
  const obj =
    typeof objOrText === 'string' ? extractJsonLoose(objOrText) : objOrText
  const rawItems =
    obj && Array.isArray(obj.items) ? obj.items : Array.isArray(obj) ? obj : []
  const out = []
  for (const it of rawItems) {
    if (!it || typeof it !== 'object') {
      continue
    }
    const label = String(it.label || '').toLowerCase()
    if (typeof it.quote !== 'string') continue
    const quote = String(it.quote || '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!SKIM_LABELS.has(label) || !quote || quote.length > 600) {
      continue
    }
    const key = quote.normalize('NFKC').replace(/\s/g, '')
    if (
      seen.has(key) ||
      (normalized !== undefined && !normalized.includes(key))
    )
      continue
    seen.add(key)
    out.push({ label, quote })
    if (out.length === 14) break
  }
  return out
}

export default {
  parseBibtex,
  parseTexHeadings,
  extractJsonLoose,
  normalizeSkimItems,
}
