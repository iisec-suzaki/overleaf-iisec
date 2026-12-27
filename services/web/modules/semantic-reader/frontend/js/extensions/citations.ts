export function citationAt(line: string, offset: number) {
  const citations =
    /\\(?:cite|citep|citet|citealp|citealt|autocite|textcite|parencite|citeauthor|citeyear|nocite)\*?\s*(?:\[[^\]]*\]\s*)*\{([^}]+)\}/gi
  const comment = line.search(/(?<!\\)%/)
  for (const match of line.matchAll(citations)) {
    const from = match.index!
    if (comment >= 0 && from > comment) break
    const to = from + match[0].length
    if (offset < from || offset >= to) continue
    const keys = match[1]
      .split(',')
      .map(key => key.trim())
      .filter(key => key && key !== '*')
    if (keys.length) return { from, to, keys }
  }
  return null
}

export function pdfCitationKey(href: string) {
  const match = /^#cite\.(?:\d+@)?(.+)$/.exec(href)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}
