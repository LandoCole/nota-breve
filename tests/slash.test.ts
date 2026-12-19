import { describe, it, expect } from 'vitest'
import { findSlash, matchCommands } from '../src/renderer/src/slash'

describe('findSlash', () => {
  it('opens at line start and after a space', () => {
    expect(findSlash('/', 1)).toEqual({ start: 0, query: '' })
    expect(findSlash('hello /he', 9)).toEqual({ start: 6, query: 'he' })
    expect(findSlash('one\n/head', 9)).toEqual({ start: 4, query: 'head' })
    expect(findSlash('x /heading 2', 12)).toEqual({ start: 2, query: 'heading 2' })
  })
  it('ignores slashes inside words, paths and URLs', () => {
    expect(findSlash('and/or', 6)).toBeNull()
    expect(findSlash('https://', 8)).toBeNull()
    expect(findSlash('see /usr/bin', 12)).toBeNull()
    expect(findSlash('/a b c', 6)).toBeNull()
  })
})

describe('matchCommands', () => {
  it('ranks label prefix matches first', () => {
    expect(matchCommands('head').map((c) => c.id).slice(0, 3)).toEqual(['h1', 'h2', 'h3'])
    expect(matchCommands('todo')[0].id).toBe('todo')
    expect(matchCommands('check')[0].id).toBe('todo')
    expect(matchCommands('h2')[0].id).toBe('h2')
  })
  it('returns everything for an empty query and nothing for nonsense', () => {
    expect(matchCommands('').length).toBeGreaterThan(10)
    expect(matchCommands('zzzz')).toEqual([])
  })
})
