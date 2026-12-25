import xtermHeadless from '@xterm/headless'
import { describe, expect, it } from 'vitest'
import { LineEditor } from './lineEditor'

const { Terminal } = xtermHeadless

const UP = '\x1b[A'
const DOWN = '\x1b[B'
const LEFT = '\x1b[D'
const HOME = '\x1b[H'

/** Renders the editor into a real (headless) xterm so tests assert on what the user sees. */
function harness(cols = 20, rows = 8) {
  const term = new Terminal({ cols, rows, convertEol: true, allowProposedApi: true })
  let flushed = Promise.resolve()
  const submitted: string[] = []
  const editor = new LineEditor({
    cols,
    write: (data) => {
      flushed = flushed.then(() => new Promise<void>((resolve) => term.write(data, resolve)))
    },
    submit: (line) => submitted.push(line),
  })

  async function screen(): Promise<string[]> {
    await flushed
    const buffer = term.buffer.active
    const lines: string[] = []
    for (let i = 0; i < buffer.length; i += 1) lines.push(buffer.getLine(i)?.translateToString(true) ?? '')
    while (lines.length && lines[lines.length - 1] === '') lines.pop()
    return lines
  }

  async function cursor(): Promise<[col: number, row: number]> {
    await flushed
    const buffer = term.buffer.active
    return [buffer.cursorX, buffer.baseY + buffer.cursorY]
  }

  return { editor, submitted, screen, cursor, term }
}

describe('LineEditor', () => {
  it('echoes typing and submits the line on enter', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('ls -a')
    h.editor.feed('\r')

    expect(h.submitted).toEqual(['ls -a'])
    expect(await h.screen()).toEqual(['$ ls -a'])
    expect(await h.cursor()).toEqual([0, 1])
    expect(h.editor.isActive).toBe(false)
  })

  it('edits in the middle of the line with arrows, backspace and delete', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('cta notes')
    h.editor.feed(HOME + '\x1b[C\x1b[C')
    h.editor.feed('\x7f' + 'at')
    h.editor.feed('\x1b[3~')

    expect(h.editor.line).toBe('cat notes')
    expect(await h.screen()).toEqual(['$ cat notes'])
    expect(await h.cursor()).toEqual([5, 0])
  })

  it('keeps wrapped input and the cursor aligned across rows', async () => {
    const h = harness(10)
    h.editor.prompt('$ ')
    h.editor.feed('abcdefgh') // fills the first row exactly
    expect(await h.cursor()).toEqual([0, 1])

    h.editor.feed('ijklmnopqrst')
    expect(await h.screen()).toEqual(['$ abcdefgh', 'ijklmnopqr', 'st'])

    h.editor.feed(HOME + 'X')
    expect(await h.screen()).toEqual(['$ Xabcdefg', 'hijklmnopq', 'rst'])
    expect(await h.cursor()).toEqual([3, 0])

    h.editor.feed('\x05' + '\x7f'.repeat(3)) // shrink back to an exact two-row fit
    expect(await h.screen()).toEqual(['$ Xabcdefg', 'hijklmnopq'])
    expect(h.editor.line).toBe('Xabcdefghijklmnopq')
    expect(await h.cursor()).toEqual([0, 2])
  })

  it('walks history with up/down and restores the unsent draft', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('first\r')
    h.editor.prompt('$ ')
    h.editor.feed('second\r')
    h.editor.prompt('$ ')
    h.editor.feed('dra')

    h.editor.feed(UP)
    expect(h.editor.line).toBe('second')
    h.editor.feed(UP + UP)
    expect(h.editor.line).toBe('first')
    h.editor.feed(DOWN + DOWN)
    expect(h.editor.line).toBe('dra')
    expect((await h.screen()).at(-1)).toBe('$ dra')
  })

  it('does not record blank lines or consecutive duplicates in history', () => {
    const h = harness()
    for (const line of ['ls', 'ls', '   ', 'pwd']) {
      h.editor.prompt('$ ')
      h.editor.feed(`${line}\r`)
    }
    expect(h.editor.getHistory()).toEqual(['ls', 'pwd'])
  })

  it('cancels the line on Ctrl+C without submitting', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('rm thing' + LEFT + LEFT)
    h.editor.feed('\x03')

    expect(h.submitted).toEqual([])
    expect(h.editor.line).toBe('')
    expect(await h.screen()).toEqual(['$ rm thing^C', '$ '])
    expect(await h.cursor()).toEqual([2, 1])
  })

  it('hands Ctrl+C to the interrupt handler instead of re-prompting locally', async () => {
    const h = harness()
    let interrupts = 0
    const editor = new LineEditor({ cols: 20, write: (d) => h.term.write(d), submit: () => {}, interrupt: () => interrupts++ })
    editor.prompt('Password: ', { echo: false })
    editor.feed('secret\x03')
    await new Promise<void>((r) => h.term.write('', r))

    expect(interrupts).toBe(1)
    expect(editor.isActive).toBe(false)
    expect(editor.line).toBe('')
    expect(await h.screen()).toEqual(['Password: ^C'])
  })

  it('clears the screen on Ctrl+L and keeps the current input', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('one\r')
    h.editor.prompt('$ ')
    h.editor.feed('two')
    h.editor.feed('\x0c')

    expect(await h.screen()).toEqual(['$ two'])
    expect(await h.cursor()).toEqual([5, 0])
  })

  it('kills text with Ctrl+U and Ctrl+W', () => {
    const h = harness(40)
    h.editor.prompt('$ ')
    h.editor.feed('cat some file')
    h.editor.feed('\x17')
    expect(h.editor.line).toBe('cat some ')
    h.editor.feed('\x15')
    expect(h.editor.line).toBe('')
  })

  it('runs a multi-line paste one command at a time, waiting for each prompt', async () => {
    const h = harness(40)
    h.editor.prompt('$ ')
    h.editor.feed('whoami\rls\rpartial')

    expect(h.submitted).toEqual(['whoami'])
    h.editor.prompt('# ')
    expect(h.submitted).toEqual(['whoami', 'ls'])
    h.editor.prompt('# ')
    expect(h.editor.line).toBe('partial')
    expect(await h.screen()).toEqual(['$ whoami', '# ls', '# partial'])
  })

  it('buffers keystrokes typed while a command is running', () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('slow\r')
    h.editor.feed('next')
    expect(h.editor.line).toBe('')

    h.editor.prompt('$ ')
    expect(h.editor.line).toBe('next')
  })

  it('hides password input and keeps it out of history', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.feed('su root\r')
    h.editor.prompt('Password: ', { echo: false })
    h.editor.feed('hunter2' + LEFT + UP + '\x7f' + '2\r')

    expect(h.submitted).toEqual(['su root', 'hunter2'])
    expect(h.editor.getHistory()).toEqual(['su root'])
    expect(await h.screen()).toEqual(['$ su root', 'Password: '])
    expect(await h.cursor()).toEqual([0, 2])
  })

  it('reports Tab with the text around the cursor and prints a list above the prompt', async () => {
    const h = harness(30)
    const tabs: [string, string][] = []
    const editor = new LineEditor({ cols: 30, write: (d) => h.term.write(d), submit: () => {}, tab: (b, a) => tabs.push([b, a]) })
    editor.prompt('$ ')
    editor.feed('cat ab' + LEFT + '\t')
    expect(tabs).toEqual([['cat a', 'b']])

    editor.printAbove('alpha  beta')
    await new Promise<void>((r) => h.term.write('', r))
    expect(await h.screen()).toEqual(['$ cat ab', 'alpha  beta', '$ cat ab'])
    expect(await h.cursor()).toEqual([7, 2])

    editor.hold()
    editor.feed('x\r')
    expect(editor.line).toBe('cat ab')
    editor.replaceLine('cat abc.txt ', 12)
    editor.release()
    expect(editor.line).toBe('')
    expect(editor.getHistory()).toEqual(['cat abc.txt x'])

    editor.prompt('Password: ', { echo: false })
    editor.feed('se\t')
    expect(tabs).toHaveLength(1)
  })

  it('ignores ANSI colors in the prompt when positioning the cursor', async () => {
    const h = harness()
    h.editor.prompt('\x1b[32mguest@vm\x1b[0m:~$ ')
    h.editor.feed('pwd' + LEFT)

    expect(await h.screen()).toEqual(['guest@vm:~$ pwd'])
    expect(await h.cursor()).toEqual([14, 0])
  })

  it('replaces the line from the touch input proxy and runs commands for buttons', async () => {
    const h = harness()
    h.editor.prompt('$ ')
    h.editor.replaceLine('helo', 3)
    h.editor.replaceLine('hello', 4)
    expect(await h.screen()).toEqual(['$ hello'])
    expect(await h.cursor()).toEqual([6, 0])

    expect(h.editor.run('hint')).toBe(true)
    expect(h.submitted).toEqual(['hint'])
    expect(h.editor.run('hint')).toBe(false)
  })
})
