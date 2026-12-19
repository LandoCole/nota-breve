import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {} }))
const { migrateFolders } = await import('../src/main/migrate')

function setup(settings?: object) {
  const root = mkdtempSync(join(tmpdir(), 'nota-migrate-'))
  const p = {
    oldData: join(root, 'support', 'Vote'),
    newData: join(root, 'support', 'Nota brevis'),
    oldNotes: join(root, 'docs', 'Vote'),
    newNotes: join(root, 'docs', 'Nota brevis')
  }
  mkdirSync(join(p.oldData, 'models'), { recursive: true })
  writeFileSync(join(p.oldData, 'models', 'm.gguf'), 'x')
  if (settings) writeFileSync(join(p.oldData, 'settings.json'), JSON.stringify(settings))
  mkdirSync(p.oldNotes, { recursive: true })
  writeFileSync(join(p.oldNotes, 'Note.md'), 'hello')
  return p
}

describe('migrateFolders', () => {
  it('moves data and the default notes folder, and points settings at it', () => {
    const p = setup({ notesDir: '', theme: 'dark' })
    // notesDir '' counts as default
    expect(migrateFolders(p)).toEqual({ data: true, notes: true })
    expect(existsSync(join(p.newData, 'models', 'm.gguf'))).toBe(true)
    expect(readFileSync(join(p.newNotes, 'Note.md'), 'utf8')).toBe('hello')
    const s = JSON.parse(readFileSync(join(p.newData, 'settings.json'), 'utf8'))
    expect(s).toEqual({ notesDir: p.newNotes, theme: 'dark' })
  })

  it('leaves a custom notes folder alone', () => {
    const p = setup({ notesDir: '/somewhere/else' })
    expect(migrateFolders(p)).toEqual({ data: true, notes: false })
    expect(existsSync(p.oldNotes)).toBe(true)
  })

  it('migrates even when Electron already made the new folder for its caches', () => {
    const p = setup({ notesDir: '' })
    mkdirSync(join(p.newData, 'Cache'), { recursive: true })
    mkdirSync(p.newNotes, { recursive: true }) // an empty notes folder from that launch
    expect(migrateFolders(p)).toEqual({ data: true, notes: true })
    expect(existsSync(join(p.newData, 'models', 'm.gguf'))).toBe(true)
    expect(existsSync(join(p.newNotes, 'Note.md'))).toBe(true)
  })

  it('does nothing once the new folder has the app files', () => {
    const p = setup({ notesDir: '' })
    mkdirSync(p.newData, { recursive: true })
    writeFileSync(join(p.newData, 'settings.json'), '{}')
    expect(migrateFolders(p)).toEqual({ data: false, notes: false })
    expect(existsSync(join(p.oldData, 'models'))).toBe(true)
  })

  it('never merges into a new notes folder that has notes', () => {
    const p = setup({ notesDir: '' })
    mkdirSync(p.newNotes, { recursive: true })
    writeFileSync(join(p.newNotes, 'Mine.md'), 'keep')
    expect(migrateFolders(p)).toEqual({ data: true, notes: false })
    expect(existsSync(join(p.oldNotes, 'Note.md'))).toBe(true)
  })

  it('moves the notes when no settings were ever saved', () => {
    const p = setup()
    expect(migrateFolders(p)).toEqual({ data: true, notes: true })
    expect(existsSync(join(p.newNotes, 'Note.md'))).toBe(true)
  })
})
