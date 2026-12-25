import { describe, expect, it } from 'vitest'
import { applyCompletion, formatColumns, lastTokenStart } from './complete'

describe('applyCompletion', () => {
  it('completes a single command name and adds a space', () => {
    expect(applyCompletion('who', '', { candidates: ['whoami'], common: 'whoami' })).toEqual({
      kind: 'replace',
      line: 'whoami ',
      cursor: 7,
    })
  })

  it('completes a directory without a trailing space and keeps text after the cursor', () => {
    expect(applyCompletion('cd trip', ' && ls', { candidates: ['trip-planner/'], common: 'trip-planner/' })).toEqual({
      kind: 'replace',
      line: 'cd trip-planner/ && ls',
      cursor: 16,
    })
  })

  it('extends to the shared prefix when several candidates match', () => {
    expect(applyCompletion('cat n', '', { candidates: ['notes-1.txt', 'notes-2.txt'], common: 'notes-' })).toEqual({
      kind: 'replace',
      line: 'cat notes-',
      cursor: 10,
    })
  })

  it('lists candidates relative to the typed directory when nothing more can be filled in', () => {
    expect(
      applyCompletion('ls a|cat docs/', '', { candidates: ['docs/a.md', 'docs/b/'], common: 'docs/' }),
    ).toEqual({ kind: 'list', items: ['a.md', 'b/'] })
  })

  it('does nothing without candidates or for a word that is already complete', () => {
    expect(applyCompletion('xyz', '', { candidates: [], common: '' })).toBeNull()
    expect(applyCompletion('ls ', 'x', { candidates: [], common: '' })).toBeNull()
    expect(applyCompletion('cd home/', ' ', { candidates: ['home/'], common: 'home/' })).toBeNull()
  })
})

describe('completion helpers', () => {
  it('finds the last word after spaces and shell operators', () => {
    expect(lastTokenStart('cat a.txt|gr')).toBe(10)
    expect(lastTokenStart('echo hi; ')).toBe(9)
  })

  it('formats candidates into columns that fit', () => {
    expect(formatColumns(['cat', 'cd', 'chmod', 'clear'], 16)).toBe('cat    chmod\ncd     clear')
  })
})
