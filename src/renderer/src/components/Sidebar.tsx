import { useEffect, useMemo, useRef, useState } from 'react'
import type { FolderInfo, NoteMeta } from '@shared/types'
import { groupOf, shortTime } from '../time'
import { ChevronIcon, FolderIcon, NewIcon, PenIcon, StackIcon, TrashIcon } from './Icons'

interface Props {
  open: boolean
  notes: NoteMeta[]
  folders: FolderInfo[]
  /** Folder being shown; null for all notes. */
  folder: string | null
  activeId: string | null
  onOpen(id: string): void
  onFolder(folder: string | null): void
  onCreateFolder(name: string): Promise<void>
  onRenameFolder(folder: string, name: string): Promise<void>
  onDeleteFolder(folder: string): Promise<void>
}

function inFolder(n: NoteMeta, folder: string | null): boolean {
  return folder === null || n.folder === folder || n.folder.startsWith(`${folder}/`)
}

export function Sidebar(p: Props) {
  const [query, setQuery] = useState('')
  const [picker, setPicker] = useState(false)

  useEffect(() => {
    if (!p.open) setPicker(false)
  }, [p.open])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const shown = p.notes.filter(
      (n) =>
        inFolder(n, p.folder) &&
        (!q || n.title.toLowerCase().includes(q) || n.preview.toLowerCase().includes(q))
    )
    const out: { label: string; items: NoteMeta[] }[] = []
    for (const n of shown) {
      const label = groupOf(n.updatedAt)
      if (out.at(-1)?.label !== label) out.push({ label, items: [] })
      out.at(-1)!.items.push(n)
    }
    return out
  }, [p.notes, p.folder, query])

  const current = p.folders.find((f) => f.path === p.folder)
  const label = p.folder === null ? 'All notes' : (current?.name ?? p.folder)

  return (
    <nav className={`sidebar${p.open ? '' : ' closed'}`} aria-label="Notes" aria-hidden={!p.open} inert={!p.open}>
      <button
        className="folder-switch"
        onClick={() => setPicker((v) => !v)}
        aria-expanded={picker}
        aria-controls="folder-picker"
      >
        {p.folder === null ? <StackIcon /> : <FolderIcon />}
        <span className="name">{label}</span>
        <ChevronIcon className={picker ? 'flip' : undefined} />
      </button>

      {picker ? (
        <FolderPicker
          {...p}
          onPick={(f) => {
            p.onFolder(f)
            setPicker(false)
          }}
          onClose={() => setPicker(false)}
        />
      ) : (
        <>
          <input
            className="search"
            type="search"
            placeholder={p.folder === null ? 'Search notes' : `Search ${label}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search notes"
          />
          <div className="note-list">
            {groups.length === 0 && (
              <p className="list-empty">
                {query
                  ? 'No notes match your search.'
                  : p.folder === null
                    ? 'Your notes will show up here, newest first.'
                    : `No notes in ${label} yet. New notes you make while this folder is open are saved in it.`}
              </p>
            )}
            {groups.map((g) => (
              <section key={g.label}>
                <div className="group">{g.label}</div>
                {g.items.map((n) => (
                  <button
                    key={n.id}
                    className={`note-item${n.id === p.activeId ? ' active' : ''}`}
                    onClick={() => p.onOpen(n.id)}
                    aria-current={n.id === p.activeId ? 'true' : undefined}
                  >
                    <div className="t">
                      <span>{n.title}</span>
                      <span className="ext">.{n.format}</span>
                    </div>
                    <div className="p">
                      <time>{shortTime(n.updatedAt)}</time>
                      {n.folder && n.folder !== p.folder && (
                        <span className="in">
                          <FolderIcon width={11} height={11} />
                          {n.folder.split('/').pop()}
                        </span>
                      )}
                      {n.preview || 'Empty note'}
                    </div>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </nav>
  )
}

function FolderPicker(p: Props & { onPick(folder: string | null): void; onClose(): void }) {
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [adding, renaming])

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn()
      setAdding(false)
      setRenaming(null)
      setDeleting(null)
      setError('')
    } catch (err) {
      setError(String((err as Error).message).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''))
    }
  }

  const nameField = (onDone: (v: string) => Promise<void>, placeholder: string) => (
    <form
      className="folder-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) void run(() => onDone(name.trim()))
      }}
    >
      <input
        ref={input}
        value={name}
        placeholder={placeholder}
        aria-label="Folder name"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setAdding(false)
            setRenaming(null)
          }
        }}
      />
      <button className="btn primary" type="submit" disabled={!name.trim()}>
        Save
      </button>
    </form>
  )

  const total = p.notes.length

  return (
    <div className="folder-picker" id="folder-picker" role="listbox" aria-label="Folders">
      <button
        className={`folder-row${p.folder === null ? ' active' : ''}`}
        role="option"
        aria-selected={p.folder === null}
        onClick={() => p.onPick(null)}
      >
        <StackIcon />
        <span className="name">All notes</span>
        <span className="count">{total}</span>
      </button>

      {p.folders.map((f) => {
        const depth = f.path.split('/').length - 1
        if (renaming === f.path) {
          return <div key={f.path}>{nameField((v) => p.onRenameFolder(f.path, v), f.name)}</div>
        }
        if (deleting === f.path) {
          const inside = p.notes.filter((n) => n.folder === f.path || n.folder.startsWith(`${f.path}/`)).length
          return (
            <div key={f.path} className="folder-confirm" role="alertdialog" aria-label={`Delete ${f.name}`}>
              <p>
                Delete “{f.name}”{inside > 0 ? ` and the ${inside === 1 ? 'note' : `${inside} notes`} in it` : ''}?
                It goes to the {window.vote.platform === 'darwin' ? 'Trash' : 'Recycle Bin'}.
              </p>
              <div className="row">
                <button className="btn primary" onClick={() => void run(() => p.onDeleteFolder(f.path))}>
                  Delete folder
                </button>
                <button className="btn ghost" onClick={() => setDeleting(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )
        }
        return (
          <div key={f.path} className="folder-line" style={{ paddingLeft: depth * 14 }}>
            <button
              className={`folder-row${p.folder === f.path ? ' active' : ''}`}
              role="option"
              aria-selected={p.folder === f.path}
              onClick={() => p.onPick(f.path)}
            >
              <FolderIcon />
              <span className="name">{f.name}</span>
              <span className="count">{f.count}</span>
            </button>
            <button
              className="icon-btn small"
              aria-label={`Rename ${f.name}`}
              title="Rename"
              onClick={() => {
                setName(f.name)
                setRenaming(f.path)
                setAdding(false)
              }}
            >
              <PenIcon width={14} height={14} />
            </button>
            <button
              className="icon-btn small"
              aria-label={`Delete ${f.name}`}
              title="Delete"
              onClick={() => {
                setDeleting(f.path)
                setRenaming(null)
              }}
            >
              <TrashIcon width={14} height={14} />
            </button>
          </div>
        )
      })}

      {adding ? (
        nameField(async (v) => {
          // The new folder opens (empty, ready for notes), so close the picker.
          await p.onCreateFolder(v)
          p.onClose()
        }, 'Folder name')
      ) : (
        <button
          className="folder-row add"
          onClick={() => {
            setName('')
            setAdding(true)
            setRenaming(null)
          }}
        >
          <NewIcon />
          <span className="name">New folder</span>
        </button>
      )}
      {error && <p className="folder-error">{error}</p>}
    </div>
  )
}
