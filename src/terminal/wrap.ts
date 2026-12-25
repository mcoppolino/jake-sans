// Zero-width escape sequences, line controls, runs of spaces/tabs, and words.
// oxlint-disable-next-line no-control-regex
const TOKEN = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]|\r|[ \t]+|[^ \t\r\x1b]+/g

const tabWidth = (col: number) => 8 - (col % 8)

function spaceWidth(spaces: string, col: number): number {
  let w = 0
  for (const ch of spaces) w += ch === '\t' ? tabWidth(col + w) : 1
  return w
}

function wrapLine(line: string, cols: number): string {
  let out = ''
  let col = 0
  let gap = ''
  // An escape right after a word stays with it; one after a space waits for the next word,
  // so styles never spread onto the spaces where a line may break.
  let esc = ''
  for (const token of line.match(TOKEN) ?? []) {
    if (token[0] === '\x1b') {
      if (gap) esc += token
      else out += token
    } else if (token === '\r') {
      out += esc + token
      esc = ''
      col = 0
      gap = ''
    } else if (token[0] === ' ' || token[0] === '\t') {
      if (col === 0) {
        // Indentation at the start of a line is kept as written.
        out += esc + token
        esc = ''
        col += spaceWidth(token, col)
      } else {
        gap += token
      }
    } else {
      const chars = Array.from(token)
      const gapWidth = spaceWidth(gap, col)
      if (col + gapWidth + chars.length <= cols) {
        out += gap + esc + token
        col += gapWidth + chars.length
      } else if (chars.length <= cols) {
        out += `\n${esc}${token}`
        col = chars.length
      } else {
        // A token wider than the terminal: start it on a fresh line and cut it at the edge.
        if (col > 0) out += '\n'
        out += esc
        for (let i = 0; i < chars.length; i += cols) out += (i ? '\n' : '') + chars.slice(i, i + cols).join('')
        col = chars.length % cols || cols
      }
      gap = ''
      esc = ''
    }
  }
  if (gap && col + spaceWidth(gap, col) <= cols) out += gap
  return out + esc
}

/** Soft-wraps terminal output at word boundaries so words aren't split at the right edge. */
export function wrapText(text: string, cols: number): string {
  if (cols < 8) return text
  return text
    .split('\n')
    .map((line) => wrapLine(line, cols))
    .join('\n')
}
