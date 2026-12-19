import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import type { FolderInfo, Note, NoteFormat, NoteMeta } from '../shared/types'
import { UNTITLED, sanitizeTitle } from '../shared/text'

export { sanitizeTitle, titleFromText, isUntitled } from '../shared/text'

/**
 * Notes are plain files: "<title>.md" or "<title>.txt", either directly in
 * the notes folder or in a subfolder of it. A note's id is its path relative
 * to the notes folder with "/" separators ("Work/Plan.md"), its file stem is
 * its title, and the file's modified time orders the list. Folders are real
 * folders on disk. No database, no sidecar files.
 */

const EXTS: Record<string, NoteFormat> = { '.md': 'md', '.txt': 'txt' }
const MAX_DEPTH = 4

function formatOf(id: string): NoteFormat | null {
  return EXTS[extname(id).toLowerCase()] ?? null
}

function validSegment(s: string): boolean {
  return !!s && s !== '.' && s !== '..' && !s.startsWith('.') && !/[\\:*?"<>|\u0000-\u001f]/.test(s)
}

/** Reject any folder path that could leave the notes folder. "" is the top level. */
export function assertFolder(folder: string): void {
  if (folder === '') return
  const parts = folder.split('/')
  if (parts.length > MAX_DEPTH || !parts.every(validSegment)) throw new Error(`Not a folder: ${folder}`)
}

/** Reject anything that is not a note file inside the notes folder. */
export function assertNoteId(id: string): void {
  const parts = id ? id.split('/') : []
  if (parts.length === 0 || parts.length > MAX_DEPTH + 1 || !parts.every(validSegment) || !formatOf(id)) {
    throw new Error(`Not a note file: ${id}`)
  }
}

export function folderOf(id: string): string {
  const i = id.lastIndexOf('/')
  return i === -1 ? '' : id.slice(0, i)
}

function fileOf(id: string): string {
  return id.slice(id.lastIndexOf('/') + 1)
}

function joinId(folder: string, file: string): string {
  return folder ? `${folder}/${file}` : file
}

function previewOf(body: string, title = ''): string {
  // Skip a leading "# Title" that only repeats the note's name.
  const m = body.match(/^\s*#\s+(.+?)\s*(?:\n|$)/)
  if (m && m[1].trim().toLowerCase() === title.trim().toLowerCase()) body = body.slice(m[0].length)
  return body
    .replace(/^\s*(?:#+|[-*+](?:\s+\[[ xX]\])?|\d+[.)]|>)\s+/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export class NotesStore {
  constructor(public dir: string) {}

  async ensureDir(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true })
  }

  /** Absolute path for a note id or folder path. */
  abs(rel: string): string {
    return rel ? join(this.dir, ...rel.split('/')) : this.dir
  }

  private path(id: string): string {
    assertNoteId(id)
    return this.abs(id)
  }

  private async meta(id: string, body?: string): Promise<NoteMeta> {
    const p = this.path(id)
    const stat = await fs.stat(p)
    const text = body ?? (await readHead(p))
    const file = fileOf(id)
    const title = file.slice(0, -extname(file).length)
    return {
      id,
      title,
      format: formatOf(id)!,
      folder: folderOf(id),
      updatedAt: stat.mtimeMs,
      preview: previewOf(text, title)
    }
  }

  /** Walk the notes folder: every note file and every folder, skipping hidden ones. */
  private async walk(): Promise<{ notes: string[]; folders: string[] }> {
    await this.ensureDir()
    const notes: string[] = []
    const folders: string[] = []
    const visit = async (rel: string, depth: number) => {
      let entries: import('node:fs').Dirent[] = []
      try {
        entries = await fs.readdir(this.abs(rel), { withFileTypes: true })
      } catch {
        return
      }
      for (const e of entries) {
        if (!validSegment(e.name)) continue
        const child = joinId(rel, e.name)
        if (e.isDirectory() && depth < MAX_DEPTH) {
          folders.push(child)
          await visit(child, depth + 1)
        } else if (e.isFile() && formatOf(e.name)) {
          notes.push(child)
        }
      }
    }
    await visit('', 0)
    return { notes, folders }
  }

  async list(): Promise<NoteMeta[]> {
    const { notes } = await this.walk()
    const metas = await Promise.all(notes.map((id) => this.meta(id).catch(() => null)))
    return metas.filter((m): m is NoteMeta => !!m).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async folders(): Promise<FolderInfo[]> {
    const { notes, folders } = await this.walk()
    return folders
      .map((path) => ({
        path,
        name: fileOf(path),
        count: notes.filter((n) => folderOf(n) === path).length
      }))
      .sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' }))
  }

  async read(id: string): Promise<Note> {
    const body = await fs.readFile(this.path(id), 'utf8')
    return { ...(await this.meta(id, body)), body }
  }

  /** Pick a name in `folder` that is not taken yet: "Title", "Title 2", ... */
  private async freeName(folder: string, base: string, ext: string, except?: string): Promise<string> {
    let names: string[] = []
    try {
      names = (await fs.readdir(this.abs(folder))).map((n) => n.toLowerCase())
    } catch {
      // Folder does not exist yet; every name is free.
    }
    const skip = except?.toLowerCase()
    for (let i = 1; ; i++) {
      const name = `${i === 1 ? base : `${base} ${i}`}${ext}`
      // Lower-case compare: macOS and Windows file systems ignore case.
      if (name.toLowerCase() === skip || !names.includes(name.toLowerCase())) return name
    }
  }

  private async freeId(folder: string, title: string, format: NoteFormat, except?: string): Promise<string> {
    const name = await this.freeName(folder, sanitizeTitle(title), `.${format}`, except ? fileOf(except) : undefined)
    return joinId(folder, name)
  }

  async create(format: NoteFormat, folder = ''): Promise<Note> {
    assertFolder(folder)
    await fs.mkdir(this.abs(folder), { recursive: true })
    const id = await this.freeId(folder, UNTITLED, format)
    await fs.writeFile(this.abs(id), '', { flag: 'wx' })
    return this.read(id)
  }

  async save(id: string, body: string): Promise<NoteMeta> {
    const p = this.path(id)
    const tmp = join(this.abs(folderOf(id)), `.${fileOf(id)}.${process.pid}.tmp`)
    await fs.writeFile(tmp, body, 'utf8')
    await fs.rename(tmp, p)
    return this.meta(id, body)
  }

  async rename(id: string, title: string): Promise<NoteMeta> {
    this.path(id)
    const next = await this.freeId(folderOf(id), title, formatOf(id)!, id)
    if (next !== id) await fs.rename(this.abs(id), this.abs(next))
    return this.meta(next)
  }

  async setFormat(id: string, format: NoteFormat): Promise<NoteMeta> {
    if (formatOf(id) === format) return this.meta(id)
    const file = fileOf(id)
    const next = await this.freeId(folderOf(id), file.slice(0, -extname(file).length), format)
    await fs.rename(this.path(id), this.abs(next))
    return this.meta(next)
  }

  /** Move a note into another folder ("" for the top level), keeping its title if free. */
  async move(id: string, folder: string): Promise<NoteMeta> {
    this.path(id)
    assertFolder(folder)
    if (folderOf(id) === folder) return this.meta(id)
    await fs.mkdir(this.abs(folder), { recursive: true })
    const file = fileOf(id)
    const next = await this.freeId(folder, file.slice(0, -extname(file).length), formatOf(id)!)
    await fs.rename(this.abs(id), this.abs(next))
    return this.meta(next)
  }

  /** Create a folder (inside `parent`, "" for the top level); a taken name gets a number. */
  async createFolder(name: string, parent = ''): Promise<string> {
    assertFolder(parent)
    const clean = sanitizeTitle(name)
    const folder = joinId(parent, await this.freeName(parent, clean === UNTITLED ? 'New folder' : clean, ''))
    assertFolder(folder)
    await fs.mkdir(this.abs(folder), { recursive: true })
    return folder
  }

  async renameFolder(folder: string, name: string): Promise<string> {
    assertFolder(folder)
    if (!folder) throw new Error('The top level cannot be renamed.')
    const parent = folderOf(folder)
    const next = joinId(parent, await this.freeName(parent, sanitizeTitle(name), '', fileOf(folder)))
    if (next !== folder) await fs.rename(this.abs(folder), this.abs(next))
    return next
  }

  /**
   * Vaporize: delete every note in a folder and its subfolders (null: every
   * note), for good, then remove the folders that leaves empty. Files that
   * are not notes stay, and so do the folders holding them. Not the Trash:
   * moving to the Trash hangs or fails on iCloud-synced folders. Returns the
   * number of notes deleted.
   */
  async vaporize(folder: string | null): Promise<number> {
    if (folder !== null) {
      assertFolder(folder)
      if (!folder) throw new Error('Use null to vaporize every note.')
    }
    const inside = (rel: string) => folder === null || rel === folder || rel.startsWith(`${folder}/`)
    const { notes, folders } = await this.walk()
    const doomed = notes.filter(inside)
    await Promise.all(doomed.map((id) => fs.rm(this.abs(id), { force: true })))
    // Deepest folders first, so their parents are empty by the time we reach them.
    const dirs = folders.filter(inside).sort((a, b) => b.split('/').length - a.split('/').length)
    for (const dir of dirs) {
      for (const junk of JUNK_FILES) await fs.rm(join(this.abs(dir), junk), { force: true })
      await fs.rmdir(this.abs(dir)).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOTEMPTY' && err.code !== 'EEXIST' && err.code !== 'ENOENT') throw err
      })
    }
    return doomed.length
  }
}

/** Files the OS drops into folders on its own; they should not keep an empty folder alive. */
const JUNK_FILES = ['.DS_Store', 'Thumbs.db', 'desktop.ini']

async function readHead(p: string): Promise<string> {
  const fh = await fs.open(p, 'r')
  try {
    const buf = Buffer.alloc(600)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    return buf.subarray(0, bytesRead).toString('utf8')
  } finally {
    await fh.close()
  }
}
