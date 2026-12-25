import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { ApiError, type ApiClient } from '../api/client'
import type { SessionResponse, SolvedEvent } from '../api/types'
import { stripAnsi, visibleWidth } from './ansi'
import { applyCompletion, formatColumns } from './complete'
import { wrapText } from './wrap'
import { LineEditor } from './lineEditor'

export const KEYS = {
  up: '\x1b[A',
  down: '\x1b[B',
  right: '\x1b[C',
  left: '\x1b[D',
  interrupt: '\x03',
  clear: '\x0c',
} as const

const C = {
  ok: '\x1b[32m',
  dim: '\x1b[2m',
  warn: '\x1b[33m',
  err: '\x1b[31m',
  reset: '\x1b[0m',
}

const THEME: ITheme = {
  background: '#050b07',
  foreground: '#8dffa8',
  cursor: '#8dffa8',
  cursorAccent: '#050b07',
  selectionBackground: 'rgba(141, 255, 168, 0.28)',
  black: '#0b1a10',
  red: '#ff6b6b',
  green: '#8dffa8',
  yellow: '#ffd479',
  blue: '#6fc3ff',
  magenta: '#d79bff',
  cyan: '#7ff5e1',
  white: '#cfe8d5',
  brightBlack: '#6fa67f',
  brightRed: '#ff8f8f',
  brightGreen: '#b6ffc6',
  brightYellow: '#ffe3a3',
  brightBlue: '#9bd5ff',
  brightMagenta: '#e5bcff',
  brightCyan: '#a8fff0',
  brightWhite: '#f2fff5',
}

const BOOT_LOG: readonly [status: string, text: string][] = [
  ['', 'booting virtual kernel 6.1.0'],
  ['OK', 'Mounted /home'],
  ['OK', 'Started network link'],
  ['OK', 'Started virtual shell'],
  ['OK', 'Started login session'],
]

const HISTORY_KEY = 'tty.history'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function loadHistory(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export interface TerminalSessionOptions {
  container: HTMLElement
  api: ApiClient
  touch: boolean
  reducedMotion: boolean
  fontSize: number
  onSolved: (events: SolvedEvent[]) => Promise<void>
  onAuthLost: (message: string) => void
  onBusyChange?: (busy: boolean) => void
  onPrompt?: (echo: boolean) => void
  /** The input line changed without a keystroke (e.g. Tab completion), for the touch input proxy. */
  onLineChange?: (line: string, cursor: number) => void
}

// Fallback when the server doesn't say (e.g. a session restored mid-`su`).
const PAGER_PROMPT = /\(END\)\s*$|^:\s*$/

const looksLikePasswordPrompt = (prompt: string) => /password[^:]*:\s*$/i.test(stripAnsi(prompt))

/** Owns the xterm instance, the line editor and the request loop for one shell session. */
export class TerminalSession {
  readonly term: Terminal
  private readonly fit = new FitAddon()
  private readonly editor: LineEditor
  private readonly opts: TerminalSessionOptions
  private readonly resizeObserver: ResizeObserver
  private promptText = '$ '
  private echo = true
  private completing = false
  private touchSubmitPending = false
  private disposed = false

  constructor(opts: TerminalSessionOptions) {
    this.opts = opts
    this.term = new Terminal({
      theme: THEME,
      fontFamily: "'VT Tilde', 'VT323', ui-monospace, Menlo, monospace",
      fontSize: opts.fontSize,
      lineHeight: 1.12,
      // Keeps dim and dark ANSI colors from the server readable on the dark background.
      minimumContrastRatio: 4.5,
      cursorBlink: true,
      cursorStyle: 'block',
      convertEol: true,
      scrollback: 2000,
      allowTransparency: true,
      macOptionIsMeta: false,
      screenReaderMode: false,
    })
    this.term.loadAddon(this.fit)
    this.term.open(opts.container)
    this.fit.fit()

    this.editor = new LineEditor({
      cols: this.term.cols,
      history: loadHistory(),
      write: (data) => this.write(data),
      submit: (line) => void this.execute(line),
      tab: (before, after) => void this.complete(before, after),
      interrupt: () => void this.interrupt(),
    })

    if (opts.touch && this.term.textarea) {
      // Touch devices type through a native input proxy; keep xterm's textarea from opening a keyboard.
      this.term.textarea.readOnly = true
      this.term.textarea.inputMode = 'none'
      this.term.textarea.tabIndex = -1
    } else {
      this.term.onData((data) => this.editor.feed(data))
      this.term.attachCustomKeyEventHandler((event) => this.handleKey(event))
      for (const [attr, value] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false']]) {
        this.term.textarea?.setAttribute(attr, value)
      }
    }

    this.resizeObserver = new ResizeObserver(() => this.refit())
    this.resizeObserver.observe(opts.container)
  }

  /** Plays the boot log when `fresh`, then prints the MOTD and the first prompt. */
  async start(fresh: boolean): Promise<SessionResponse | null> {
    const load = () =>
      this.opts.api.session().then(
        (session) => ({ session }),
        (error: unknown) => ({ error }),
      )
    let pending = load()
    if (fresh) await this.boot()
    for (let attempt = 0; ; attempt += 1) {
      const result = await pending
      if (this.disposed) return null
      if ('session' in result) {
        if (!fresh) this.writeLine(`${C.dim}Welcome back. Picking up where you left off.${C.reset}`)
        this.writeOutput(result.session.motd)
        this.promptText = result.session.prompt || this.promptText
        this.echo = !looksLikePasswordPrompt(this.promptText)
        this.showPrompt()
        return result.session
      }
      if (result.error instanceof ApiError && result.error.kind === 'auth') {
        this.reportError(result.error)
        return null
      }
      if (attempt === 0) {
        this.reportError(result.error)
        this.writeLine(`${C.dim}Trying again…${C.reset}`)
      }
      await sleep(Math.min(15_000, 3000 * (attempt + 1)))
      pending = load()
    }
  }

  focus(): void {
    if (!this.opts.touch) this.term.focus()
  }

  /** Plain text of the last `maxLines` rows, with wrapped rows joined back into one line. */
  recentText(maxLines = 400): string {
    const buffer = this.term.buffer.active
    const lines: string[] = []
    for (let i = Math.max(0, buffer.length - maxLines); i < buffer.length; i += 1) {
      const row = buffer.getLine(i)
      if (!row) continue
      const text = row.translateToString(true)
      if (row.isWrapped && lines.length) lines[lines.length - 1] += text
      else lines.push(text)
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
    return lines.join('\n')
  }

  blur(): void {
    this.term.blur()
  }

  /** Runs a command as if typed, e.g. from the hint button. */
  run(line: string): boolean {
    return this.editor.run(line)
  }

  /** Mirrors the touch proxy input into the terminal line. */
  syncTouchLine(value: string, cursor: number): void {
    // While a completion is in flight the terminal line is the source of truth.
    if (!this.completing) this.editor.replaceLine(value, cursor)
  }

  /** Sends a key from the touch key bar and returns the resulting line for the proxy input. */
  sendKey(sequence: string): { line: string; cursor: number } {
    this.editor.feed(sequence)
    return { line: this.editor.line, cursor: this.editor.cursorIndex }
  }

  submitTouchLine(value: string): void {
    if (!this.editor.isActive) return
    if (this.completing) {
      this.touchSubmitPending = true
      return
    }
    this.editor.replaceLine(value)
    this.editor.feed('\r')
  }

  get isReady(): boolean {
    return this.editor.isActive
  }

  writeLine(text: string): void {
    this.write(`${wrapText(text, this.term.cols)}\r\n`)
  }

  /** A short in-terminal progress bar for unlock moments; it clears itself when done. */
  async playDecrypt(label: string): Promise<void> {
    const width = Math.max(8, Math.min(24, this.term.cols - visibleWidth(label) - 2))
    const steps = this.opts.reducedMotion ? 1 : width
    for (let i = 1; i <= steps && !this.disposed; i += 1) {
      const filled = Math.round((i / steps) * width)
      this.write(`\r\x1b[K${label} ${C.ok}${'▓'.repeat(filled)}${C.dim}${'░'.repeat(width - filled)}${C.reset}`)
      await sleep(this.opts.reducedMotion ? 0 : 55)
    }
    this.write('\r\x1b[K')
  }

  dispose(): void {
    this.disposed = true
    this.editor.deactivate()
    this.resizeObserver.disconnect()
    this.term.dispose()
  }

  private write(data: string): void {
    if (!this.disposed) this.term.write(data)
  }

  private writeOutput(text: string): void {
    if (!text) return
    this.write(wrapText(text, this.term.cols))
    if (visibleWidth(text) > 0) this.write('\r\n')
  }

  private showPrompt(): void {
    if (this.disposed) return
    this.editor.prompt(this.promptText, { echo: this.echo })
    this.opts.onPrompt?.(this.echo)
  }

  private async boot(): Promise<void> {
    const fast = this.opts.reducedMotion
    for (const [status, text] of BOOT_LOG) {
      if (this.disposed) return
      const tag = status ? `[  ${C.ok}${status}${C.reset}  ] ` : `${C.dim}[    0.000000]${C.reset} `
      this.writeLine(`${tag}${text}`)
      await sleep(fast ? 0 : 170 + Math.random() * 140)
    }
    this.writeLine('')
  }

  /** Ctrl+C. A pending password prompt or pager lives on the server, so the server cancels it. */
  private async interrupt(): Promise<void> {
    const pending = !this.echo || PAGER_PROMPT.test(stripAnsi(this.promptText))
    if (!pending) return this.showPrompt()
    this.opts.onBusyChange?.(true)
    try {
      const res = await this.opts.api.interrupt()
      if (this.disposed) return
      this.writeOutput(res.output)
      if (res.prompt) this.promptText = res.prompt
      this.echo = res.echo ?? !looksLikePasswordPrompt(this.promptText)
    } catch (error) {
      if (this.reportError(error)) return
    } finally {
      this.opts.onBusyChange?.(false)
    }
    this.showPrompt()
  }

  private async complete(before: string, after: string): Promise<void> {
    if (this.completing || !this.echo) return
    const line = before + after
    const cursor = Array.from(before).length
    this.completing = true
    this.editor.hold()
    try {
      const res = await Promise.race([this.opts.api.complete(before), sleep(3000).then(() => null)])
      // The touch input can still change the line while keys are held; never overwrite that.
      const unchanged = this.editor.isActive && this.editor.line === line && this.editor.cursorIndex === cursor
      if (this.disposed || !res || !unchanged) return
      const result = applyCompletion(before, after, res)
      if (result?.kind === 'replace') this.editor.replaceLine(result.line, result.cursor)
      else if (result?.kind === 'list') this.editor.printAbove(formatColumns(result.items, this.term.cols))
    } catch (error) {
      // Completion is best effort; only a lost session needs the user's attention.
      if (error instanceof ApiError && error.kind === 'auth' && !this.disposed) {
        this.editor.deactivate()
        this.write('\r\n')
        this.reportError(error)
      }
    } finally {
      this.completing = false
      // Replaying held keys can start another completion; that one finishes the job.
      this.editor.release()
      if (!this.completing && this.touchSubmitPending) {
        this.touchSubmitPending = false
        this.editor.feed('\r')
      } else if (!this.completing && this.editor.isActive) {
        this.opts.onLineChange?.(this.editor.line, this.editor.cursorIndex)
      }
    }
  }

  private async execute(line: string): Promise<void> {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.editor.getHistory().slice(-100)))
    } catch {
      // History persistence is best effort.
    }
    if (!line.trim()) return this.showPrompt()

    this.opts.onBusyChange?.(true)
    try {
      const res = await this.opts.api.exec(line)
      if (this.disposed) return
      this.writeOutput(res.output)
      if (res.prompt) this.promptText = res.prompt
      this.echo = res.echo ?? !looksLikePasswordPrompt(this.promptText)
      const solved = (res.events ?? []).filter((e): e is SolvedEvent => e.type === 'solved')
      if (solved.length) await this.opts.onSolved(solved)
    } catch (error) {
      if (this.reportError(error)) return
    } finally {
      this.opts.onBusyChange?.(false)
    }
    this.showPrompt()
  }

  /** Prints an error; returns true when the session is over. */
  private reportError(error: unknown): boolean {
    if (!(error instanceof ApiError)) {
      this.writeLine(`${C.err}Something went wrong. Try that again.${C.reset}`)
      return false
    }
    switch (error.kind) {
      case 'auth':
        this.writeLine(`${C.err}Your session ended. Taking you back to the login screen…${C.reset}`)
        setTimeout(() => this.opts.onAuthLost('Your session ended. Log in again to keep going.'), this.opts.reducedMotion ? 0 : 1500)
        return true
      case 'rate':
        this.writeLine(`${C.warn}That's a lot of commands at once. Wait ${error.retryAfter ? `${error.retryAfter} seconds` : 'a few seconds'} and try again.${C.reset}`)
        return false
      case 'network':
        this.writeLine(`${C.err}Can't reach the server. Check your connection and try again.${C.reset}`)
        return false
      default:
        this.writeLine(`${C.err}The server had a problem (${error.status}). Try that again.${C.reset}`)
        return false
    }
  }

  private handleKey(event: KeyboardEvent): boolean {
    if (event.type !== 'keydown') return true
    const key = event.key.toLowerCase()
    const ctrlOnly = event.ctrlKey && !event.metaKey && !event.altKey
    if (ctrlOnly && key === 'c' && this.term.hasSelection()) {
      void navigator.clipboard?.writeText(this.term.getSelection()).catch(() => undefined)
      this.term.clearSelection()
      return false
    }
    // Let the browser deliver Ctrl+V / Ctrl+Shift+V as a paste event instead of a ^V byte.
    if (ctrlOnly && key === 'v') return false
    return true
  }

  private refit(): void {
    if (this.disposed) return
    const dims = this.fit.proposeDimensions()
    if (!dims || (dims.cols === this.term.cols && dims.rows === this.term.rows)) return
    this.fit.fit()
    this.editor.setCols(this.term.cols)
    this.term.scrollToBottom()
  }
}
