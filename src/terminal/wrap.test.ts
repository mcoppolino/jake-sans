import { describe, expect, it } from 'vitest'
import { stripAnsi } from './ansi'
import { wrapText } from './wrap'

describe('wrapText', () => {
  it('breaks lines at spaces instead of inside words', () => {
    expect(wrapText('hint gives a hint, help lists commands.', 20)).toBe('hint gives a hint,\nhelp lists commands.')
  })

  it('ignores color codes when measuring and keeps them in place', () => {
    const colored = 'type \x1b[1mhelp\x1b[0m for commands'
    const wrapped = wrapText(colored, 14)
    expect(stripAnsi(wrapped)).toBe('type help for\ncommands')
    expect(wrapped).toContain('\x1b[1mhelp\x1b[0m')
  })

  it('keeps indentation and existing line breaks', () => {
    expect(wrapText('flag:\n    FLAG{abc}\n', 30)).toBe('flag:\n    FLAG{abc}\n')
  })

  it('cuts only tokens that are wider than the terminal', () => {
    expect(wrapText('see aaaaaaaaaaaa', 8)).toBe('see\naaaaaaaa\naaaa')
  })

  it('leaves short lines untouched', () => {
    expect(wrapText('ls -a\r\n', 40)).toBe('ls -a\r\n')
  })
})
