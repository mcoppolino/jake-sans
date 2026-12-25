export interface CompleteResult {
  candidates: string[]
  common: string
}

export type Completion = { kind: 'replace'; line: string; cursor: number } | { kind: 'list'; items: string[] } | null

/** Start of the last word before the cursor: after whitespace or a shell operator. */
export function lastTokenStart(before: string): number {
  return before.length - (/[^\s|;&<>]*$/.exec(before)?.[0].length ?? 0)
}

/**
 * Applies a server completion for the text before the cursor. `candidates` are full replacements
 * for the last word and `common` is their longest shared prefix.
 */
export function applyCompletion(before: string, after: string, { candidates, common }: CompleteResult): Completion {
  if (!candidates.length) return null
  const start = lastTokenStart(before)
  const token = before.slice(start)
  const single = candidates.length === 1
  const word = common.length > token.length ? common : token
  const addSpace = single && !word.endsWith('/') && !after.startsWith(' ')

  if (word !== token || addSpace) {
    const head = before.slice(0, start) + word + (addSpace ? ' ' : '')
    return { kind: 'replace', line: head + after, cursor: Array.from(head).length }
  }
  if (single) return null
  // Like bash, list only the part after the directory the user already typed.
  const dir = token.slice(0, token.lastIndexOf('/') + 1)
  return { kind: 'list', items: candidates.map((c) => (c.startsWith(dir) ? c.slice(dir.length) : c)) }
}

/** Lays candidates out in columns that fit the terminal width. */
export function formatColumns(items: string[], cols: number): string {
  const width = Math.max(...items.map((s) => Array.from(s).length)) + 2
  const perRow = Math.max(1, Math.floor(cols / width))
  const rows = Math.ceil(items.length / perRow)
  const lines: string[] = []
  for (let r = 0; r < rows; r += 1) {
    let line = ''
    for (let c = 0; c < perRow; c += 1) {
      const item = items[c * rows + r]
      if (item !== undefined) line += item.padEnd(width)
    }
    lines.push(line.trimEnd())
  }
  return lines.join('\n')
}
