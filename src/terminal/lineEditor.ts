import { visibleWidth } from './ansi'

export interface LineEditorOptions {
  cols: number
  write: (data: string) => void
  submit: (line: string) => void
  /** Tab pressed: text before and after the cursor. Not called at password prompts. */
  tab?: (before: string, after: string) => void
  /** Ctrl+C after `^C` is printed. Without it the editor re-prompts locally, like bash at its own prompt. */
  interrupt?: () => void
  history?: readonly string[]
  historyLimit?: number
}

// oxlint-disable-next-line no-control-regex
const CSI_OR_SS3 = /^\x1b(?:\[[0-9;?]*[ -/]*[@-~]|O[@-~]|[bf])/

/**
 * A readline-style line editor that renders into an xterm-compatible terminal.
 *
 * Positions are tracked as offsets from the start of the prompt's last line, so wrapped
 * input can be redrawn with relative cursor moves. The editor never sits in the terminal's
 * pending-wrap state: when output ends exactly at the right margin it nudges the cursor
 * onto the next row.
 */
export class LineEditor {
  private cols: number
  private readonly write: (data: string) => void
  private readonly onSubmit: (line: string) => void
  private readonly onTab?: (before: string, after: string) => void
  private readonly onInterrupt?: () => void
  private readonly historyLimit: number
  private readonly history: string[]

  private chars: string[] = []
  private cursor = 0
  private promptText = ''
  private promptWidth = 0
  private offset = 0
  private active = false
  /** Password entry: keystrokes are kept but never drawn or recorded in history. */
  private secret = false
  /** While true, keystrokes queue up (e.g. during a Tab completion request) and replay on release. */
  private held = false
  private pending = ''
  private historyIndex = 0
  private draft: string[] = []

  constructor({ cols, write, submit, tab, interrupt, history = [], historyLimit = 200 }: LineEditorOptions) {
    this.cols = Math.max(1, cols)
    this.write = write
    this.onSubmit = submit
    this.onTab = tab
    this.onInterrupt = interrupt
    this.historyLimit = historyLimit
    this.history = history.slice(-historyLimit)
    this.historyIndex = this.history.length
  }

  get line(): string {
    return this.chars.join('')
  }

  get cursorIndex(): number {
    return this.cursor
  }

  get isActive(): boolean {
    return this.active
  }

  getHistory(): string[] {
    return [...this.history]
  }

  setCols(cols: number): void {
    this.cols = Math.max(1, cols)
  }

  /** Prints a fresh prompt, starts accepting input and replays any typeahead. */
  prompt(text: string, { echo = true }: { echo?: boolean } = {}): void {
    this.secret = !echo
    this.promptText = text
    this.promptWidth = visibleWidth(text)
    this.chars = []
    this.cursor = 0
    this.historyIndex = this.history.length
    this.draft = []
    this.active = true
    this.offset = this.promptWidth
    this.write(text + this.settle(this.offset, text.length > 0))
    this.drainPending()
  }

  /** Stops accepting input without submitting, e.g. while the session is torn down. */
  deactivate(): void {
    this.active = false
    this.held = false
    this.pending = ''
  }

  /** Feeds raw terminal input (keystrokes, escape sequences or pasted text). */
  /** Queues keystrokes until `release`, so typing during an async step isn't lost or reordered. */
  hold(): void {
    this.held = true
  }

  release(): void {
    if (!this.held) return
    this.held = false
    if (this.active) this.drainPending()
  }

  feed(data: string): void {
    if (!this.active || this.held) {
      this.pending += data
      return
    }
    let i = 0
    while (i < data.length) {
      if (this.held) {
        // A keystroke (Tab) started an async step: keep the rest for after it.
        this.pending = data.slice(i) + this.pending
        return
      }
      const ch = data[i]

      if (ch === '\x1b') {
        const match = CSI_OR_SS3.exec(data.slice(i))
        if (match) this.escape(match[0])
        i += match ? match[0].length : 1
        continue
      }

      if (ch === '\r' || ch === '\n') {
        const next = i + (ch === '\r' && data[i + 1] === '\n' ? 2 : 1)
        this.pending = data.slice(next)
        this.submit()
        return
      }

      const code = ch.charCodeAt(0)
      if (code < 0x20 || code === 0x7f) {
        this.control(ch)
        i += 1
        continue
      }

      let end = i + 1
      while (end < data.length) {
        const c = data.charCodeAt(end)
        if (c < 0x20 || c === 0x7f) break
        end += 1
      }
      this.insert(data.slice(i, end))
      i = end
    }
  }

  /** Replaces the whole input line, used by the touch input proxy. */
  replaceLine(text: string, cursor = Array.from(text).length): void {
    if (!this.active) return
    // oxlint-disable-next-line no-control-regex
    this.chars = Array.from(text.replace(/[\x00-\x1f\x7f]/g, ''))
    this.cursor = Math.max(0, Math.min(cursor, this.chars.length))
    this.redraw()
  }

  /** Prints text on its own lines below the input, then redraws the prompt and input under it. */
  printAbove(text: string): void {
    if (!this.active) return
    const end = this.promptWidth + this.shownLength
    let out = this.moveTo(this.offset, end)
    out += end > 0 && end % this.cols === 0 ? '\r' : '\r\n'
    out += text.replace(/\r?\n/g, '\r\n')
    if (!text.endsWith('\n')) out += '\r\n'
    out += this.promptText + (this.secret ? '' : this.chars.join(''))
    out += this.settle(end, true)
    out += this.moveTo(end, this.promptWidth + (this.secret ? 0 : this.cursor))
    this.offset = this.promptWidth + (this.secret ? 0 : this.cursor)
    this.write(out)
  }

  /** Types `text` as the whole line and presses enter. */
  run(text: string): boolean {
    if (!this.active) return false
    this.replaceLine(text)
    this.feed('\r')
    return true
  }

  private drainPending(): void {
    if (!this.pending) return
    const data = this.pending
    this.pending = ''
    this.feed(data)
  }

  private submit(): void {
    const line = this.line
    const end = this.promptWidth + this.shownLength
    let out = this.moveTo(this.offset, end)
    out += end > 0 && end % this.cols === 0 ? '\r' : '\r\n'
    this.write(out)
    if (!this.secret && line.trim() && this.history[this.history.length - 1] !== line) {
      this.history.push(line)
      if (this.history.length > this.historyLimit) this.history.shift()
    }
    this.active = false
    this.chars = []
    this.cursor = 0
    this.onSubmit(line)
  }

  private control(ch: string): void {
    switch (ch) {
      case '\x7f':
      case '\b':
        if (this.cursor > 0) this.splice(this.cursor - 1, this.cursor)
        return
      case '\x03': // Ctrl+C
        this.write(`${this.moveTo(this.offset, this.promptWidth + this.shownLength)}^C\r\n`)
        this.pending = ''
        if (!this.onInterrupt) {
          this.prompt(this.promptText)
          return
        }
        this.active = false
        this.chars = []
        this.cursor = 0
        this.onInterrupt()
        return
      case '\t':
        if (!this.secret) this.onTab?.(this.chars.slice(0, this.cursor).join(''), this.chars.slice(this.cursor).join(''))
        return
      case '\x0c': // Ctrl+L
        this.clearScreen()
        return
      case '\x01': // Ctrl+A
        this.moveCursor(0)
        return
      case '\x05': // Ctrl+E
        this.moveCursor(this.chars.length)
        return
      case '\x02': // Ctrl+B
        this.moveCursor(this.cursor - 1)
        return
      case '\x06': // Ctrl+F
        this.moveCursor(this.cursor + 1)
        return
      case '\x10': // Ctrl+P
        this.historyStep(-1)
        return
      case '\x0e': // Ctrl+N
        this.historyStep(1)
        return
      case '\x04': // Ctrl+D
        if (this.cursor < this.chars.length) this.splice(this.cursor, this.cursor + 1)
        return
      case '\x15': // Ctrl+U
        this.splice(0, this.cursor)
        return
      case '\x0b': // Ctrl+K
        this.splice(this.cursor, this.chars.length)
        return
      case '\x17': // Ctrl+W
        this.splice(this.wordStart(), this.cursor)
        return
      default:
    }
  }

  private escape(seq: string): void {
    if (this.secret) return
    const final = seq[seq.length - 1]
    const modified = /;\d/.test(seq) || seq === '\x1bb' || seq === '\x1bf'
    if (seq === '\x1bb' || (modified && final === 'D')) return this.moveCursor(this.wordStart())
    if (seq === '\x1bf' || (modified && final === 'C')) return this.moveCursor(this.wordEnd())
    switch (final) {
      case 'A':
        return this.historyStep(-1)
      case 'B':
        return this.historyStep(1)
      case 'C':
        return this.moveCursor(this.cursor + 1)
      case 'D':
        return this.moveCursor(this.cursor - 1)
      case 'H':
        return this.moveCursor(0)
      case 'F':
        return this.moveCursor(this.chars.length)
      case '~':
        if (seq === '\x1b[1~' || seq === '\x1b[7~') return this.moveCursor(0)
        if (seq === '\x1b[4~' || seq === '\x1b[8~') return this.moveCursor(this.chars.length)
        if (seq === '\x1b[3~' && this.cursor < this.chars.length) this.splice(this.cursor, this.cursor + 1)
        return
      default:
    }
  }

  private insert(text: string): void {
    const added = Array.from(text)
    if (this.secret) {
      this.chars.splice(this.cursor, 0, ...added)
      this.cursor += added.length
      return
    }
    if (this.cursor === this.chars.length) {
      this.chars.push(...added)
      this.cursor = this.chars.length
      const end = this.promptWidth + this.chars.length
      this.write(this.moveTo(this.offset, end - added.length) + text + this.settle(end, true))
      this.offset = end
      return
    }
    this.chars.splice(this.cursor, 0, ...added)
    this.cursor += added.length
    this.redraw()
  }

  private splice(from: number, to: number): void {
    if (to <= from) return
    this.chars.splice(from, to - from)
    this.cursor = from
    this.redraw()
  }

  private moveCursor(index: number): void {
    const next = Math.max(0, Math.min(index, this.chars.length))
    if (next === this.cursor) return
    this.cursor = next
    if (this.secret) return
    const target = this.promptWidth + next
    this.write(this.moveTo(this.offset, target))
    this.offset = target
  }

  private historyStep(direction: -1 | 1): void {
    if (this.secret) return
    const next = this.historyIndex + direction
    if (next < 0 || next > this.history.length) return
    if (this.historyIndex === this.history.length) this.draft = this.chars
    this.historyIndex = next
    this.chars = next === this.history.length ? this.draft : Array.from(this.history[next])
    this.cursor = this.chars.length
    this.redraw()
  }

  private wordStart(): number {
    let i = this.cursor
    while (i > 0 && this.chars[i - 1] === ' ') i -= 1
    while (i > 0 && this.chars[i - 1] !== ' ') i -= 1
    return i
  }

  private wordEnd(): number {
    let i = this.cursor
    while (i < this.chars.length && this.chars[i] === ' ') i += 1
    while (i < this.chars.length && this.chars[i] !== ' ') i += 1
    return i
  }

  private clearScreen(): void {
    const end = this.promptWidth + this.shownLength
    let out = `\x1b[H\x1b[2J\x1b[3J${this.promptText}${this.secret ? '' : this.chars.join('')}${this.settle(end, true)}`
    this.offset = end
    if (!this.secret) {
      out += this.moveTo(end, this.promptWidth + this.cursor)
      this.offset = this.promptWidth + this.cursor
    }
    this.write(out)
  }

  private get shownLength(): number {
    return this.secret ? 0 : this.chars.length
  }

  /** Rewrites the input from its first character and restores the cursor. */
  private redraw(): void {
    if (this.secret) return
    const start = this.promptWidth
    const end = start + this.chars.length
    let out = `${this.moveTo(this.offset, start)}\x1b[J${this.chars.join('')}`
    out += this.settle(end, this.chars.length > 0)
    out += this.moveTo(end, start + this.cursor)
    this.offset = start + this.cursor
    this.write(out)
  }

  /** Leaves the pending-wrap state after output that ended exactly at the right margin. */
  private settle(offset: number, wrote: boolean): string {
    return wrote && offset > 0 && offset % this.cols === 0 ? ' \b\x1b[K' : ''
  }

  private moveTo(from: number, to: number): string {
    if (from === to) return ''
    const rowDelta = Math.floor(to / this.cols) - Math.floor(from / this.cols)
    let out = ''
    if (rowDelta < 0) out += `\x1b[${-rowDelta}A`
    if (rowDelta > 0) out += `\x1b[${rowDelta}B`
    const col = to % this.cols
    if (col !== from % this.cols || rowDelta !== 0) out += `\x1b[${col + 1}G`
    return out
  }
}
