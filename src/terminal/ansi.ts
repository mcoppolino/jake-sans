// CSI, OSC (BEL or ST terminated) and two-byte escapes.
const ANSI_PATTERN =
  // oxlint-disable-next-line no-control-regex
  /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/** Display width of the last line of `text`, ignoring escape sequences. */
export function visibleWidth(text: string): number {
  const plain = stripAnsi(text)
  const lastLine = plain.slice(plain.lastIndexOf('\n') + 1).replace(/\r/g, '')
  return Array.from(lastLine).length
}
