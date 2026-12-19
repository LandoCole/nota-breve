import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NotesStore, sanitizeTitle, titleFromText, assertNoteId, isUntitled } from '../src/main/notes'

let store: NotesStore
beforeEach(() => {
  store = new NotesStore(mkdtempSync(join(tmpdir(), 'vote-notes-')))
})

describe('NotesStore', () => {
  it('creates untitled notes with unique names', async () => {
    const a = await store.create('md')
    const b = await store.create('md')
    expect(a.id).toBe('Untitled.md')
    expect(b.id).toBe('Untitled 2.md')
  })

  it('saves, reads and lists newest first', async () => {
    const a = await store.create('txt')
    await store.save(a.id, 'first note')
    await new Promise((r) => setTimeout(r, 20))
    const b = await store.create('md')
    await store.save(b.id, '# Second\n\nbody')
    const list = await store.list()
    expect(list.map((n) => n.id)).toEqual([b.id, a.id])
    expect(list[0].preview).toBe('Second body')
    expect((await store.read(a.id)).body).toBe('first note')
  })

  it('renames and avoids collisions', async () => {
    const a = await store.create('md')
    const b = await store.create('md')
    expect((await store.rename(a.id, 'Groceries')).id).toBe('Groceries.md')
    expect((await store.rename(b.id, 'groceries')).id).toBe('groceries 2.md')
  })

  it('changes format by extension', async () => {
    const a = await store.create('txt')
    await store.save(a.id, 'hello')
    const m = await store.setFormat(a.id, 'md')
    expect(m.id).toBe('Untitled.md')
    expect(await readdir(store.dir)).toEqual(['Untitled.md'])
  })

  it('rejects ids that escape the folder', () => {
    expect(() => assertNoteId('../x.md')).toThrow()
    expect(assertNoteId('a/b.md')).toBeUndefined()
    expect(() => assertNoteId('x.exe')).toThrow()
    expect(() => assertNoteId('.hidden.md')).toThrow()
  })
})

describe('titles', () => {
  it('sanitizes file names', () => {
    expect(sanitizeTitle('a/b:c?')).toBe('a b c')
    expect(sanitizeTitle('  ...  ')).toBe('Untitled')
    expect(sanitizeTitle('CON')).toBe('CON note')
  })
  it('builds a title from text', () => {
    expect(titleFromText('# Weekly sync\n\nstuff')).toBe('Weekly sync')
    expect(titleFromText('Remember to buy milk and eggs tomorrow morning please. Then more.')).toBe(
      'Remember to buy milk and eggs'
    )
  })
  it('detects untitled', () => {
    expect(isUntitled('Untitled')).toBe(true)
    expect(isUntitled('Untitled 3')).toBe(true)
    expect(isUntitled('Untitled thoughts')).toBe(false)
  })
})

describe('folders', () => {
  it('creates folders, saves notes into them, and lists both', async () => {
    const work = await store.createFolder('Work')
    expect(work).toBe('Work')
    expect(await store.createFolder('work')).toBe('work 2')
    const n = await store.create('md', 'Work')
    expect(n.id).toBe('Work/Untitled.md')
    expect(n.folder).toBe('Work')
    await store.save(n.id, 'hello')
    const list = await store.list()
    expect(list.map((m) => m.id)).toContain('Work/Untitled.md')
    const folders = await store.folders()
    expect(folders.find((f) => f.path === 'Work')?.count).toBe(1)
  })

  it('renames notes inside their folder', async () => {
    await store.createFolder('Work')
    const n = await store.create('md', 'Work')
    expect((await store.rename(n.id, 'Plan')).id).toBe('Work/Plan.md')
  })

  it('moves notes between folders without clobbering', async () => {
    await store.createFolder('A')
    const a = await store.create('md')
    await store.save(a.id, 'top')
    const b = await store.create('md', 'A')
    await store.save(b.id, 'in A')
    const moved = await store.move(a.id, 'A')
    expect(moved.id).toBe('A/Untitled 2.md')
    expect((await store.read(moved.id)).body).toBe('top')
    expect((await store.move(moved.id, '')).id).toBe('Untitled 2.md')
  })

  it('renames folders', async () => {
    await store.createFolder('Old')
    const n = await store.create('txt', 'Old')
    expect(await store.renameFolder('Old', 'New')).toBe('New')
    expect((await store.list())[0].id).toBe('New/Untitled.txt')
    expect(n.id).toBe('Old/Untitled.txt')
  })

  it('rejects folder paths that escape the notes folder', async () => {
    await expect(store.create('md', '../x')).rejects.toThrow()
    await expect(store.move('Untitled.md', '..')).rejects.toThrow()
    expect(() => assertNoteId('Work/../x.md')).toThrow()
    expect(() => assertNoteId('Work\\x.md')).toThrow()
  })
  it('vaporizes a folder: deletes its notes and the folders they leave empty', async () => {
    await store.createFolder('Work')
    await store.createFolder('Deep', 'Work')
    await store.create('md', 'Work')
    await store.create('txt', 'Work/Deep')
    await writeFile(store.abs('Work/Deep/.DS_Store'), '')
    const keep = await store.create('md')
    expect(await store.vaporize('Work')).toBe(2)
    expect(existsSync(store.abs('Work'))).toBe(false)
    expect((await store.list()).map((n) => n.id)).toEqual([keep.id])
  })

  it('vaporizes everything but leaves files that are not notes', async () => {
    await store.createFolder('Pics')
    await writeFile(store.abs('Pics/cat.png'), 'png')
    await store.create('md', 'Pics')
    await store.createFolder('Empty')
    await store.create('md')
    await writeFile(store.abs('readme.pdf'), 'pdf')
    expect(await store.vaporize(null)).toBe(2)
    expect(await store.list()).toEqual([])
    expect((await readdir(store.dir)).sort()).toEqual(['Pics', 'readme.pdf'])
    expect(await readdir(store.abs('Pics'))).toEqual(['cat.png'])
  })

  it('refuses to vaporize outside the notes folder', async () => {
    await expect(store.vaporize('..')).rejects.toThrow()
    await expect(store.vaporize('')).rejects.toThrow()
  })
})
