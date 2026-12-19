import { useEffect, useMemo, useRef, useState } from 'react'
import type { FolderInfo, NoteMeta } from '@shared/types'
import { groupOf, shortTime } from '../time'
import { CheckIcon, ChevronIcon, CopyIcon, FolderIcon, NewIcon, PenIcon, StackIcon, TrashIcon, ZapIcon } from './Icons'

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
  /** Zap every note in the folder (null: every note) away. `from` is where the zap starts. */
  onVaporize(folder: string | null, from: { x: number; y: number }): Promise<void>
  onNew(): void
  /** Copy a note's text to the clipboard; false when there was nothing to copy. */
  onCopy(id: string): Promise<boolean>
}

function inFolder(n: NoteMeta, folder: string | null): boolean {
  return folder === null || n.folder === folder || n.folder.startsWith(`${folder}/`)
}

export function Sidebar(p: Props) {
  const [query, setQuery] = useState('')
  const [picker, setPicker] = useState(false)
  const [charging, setCharging] = useState(false)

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
  const inView = useMemo(() => p.notes.filter((n) => inFolder(n, p.folder)).length, [p.notes, p.folder])

  return (
    <nav className={`sidebar${p.open ? '' : ' closed'}${charging ? ' charging' : ''}`} aria-label="Notes" aria-hidden={!p.open} inert={!p.open}>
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
          <button className="new-note" onClick={p.onNew}>
            <NewIcon width={16} height={16} />
            <span className="name">{p.folder === null ? 'New note' : `New note in ${label}`}</span>
          </button>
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
                  <div key={n.id} className="note-row">
                    <button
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
                    <CopyButton title={n.title} onCopy={() => p.onCopy(n.id)} />
                  </div>
                ))}
              </section>
            ))}
          </div>
          {(inView > 0 || p.folder !== null) && (
            <VaporizeButton
              label={p.folder === null ? 'all notes' : label}
              count={inView}
              onCharge={setCharging}
              onFire={(from) => p.onVaporize(p.folder, from)}
            />
          )}
        </>
      )}
    </nav>
  )
}

/** Copies a note's text; shows a check for a moment when it worked. */
function CopyButton(p: { title: string; onCopy(): Promise<boolean> }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      className={`copy-note${copied ? ' copied' : ''}`}
      aria-label={`Copy the text of ${p.title}`}
      title="Copy text"
      onClick={async () => {
        if (!(await p.onCopy())) return
        setCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1400)
      }}
    >
      {copied ? <CheckIcon width={15} height={15} /> : <CopyIcon width={15} height={15} />}
    </button>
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

const HOLD_MS = 700

/**
 * Press and hold to vaporize. Holding (rather than a confirm dialog) keeps it
 * instant but hard to hit by accident; letting go early cancels.
 */
function VaporizeButton(p: {
  label: string
  count: number
  onCharge(on: boolean): void
  onFire(from: { x: number; y: number }): Promise<void>
}) {
  const [holding, setHolding] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = useRef(0)
  const button = useRef<HTMLButtonElement>(null)

  const start = () => {
    if (busy || holding) return
    setHolding(true)
    p.onCharge(true)
    timer.current = window.setTimeout(() => {
      setHolding(false)
      p.onCharge(false)
      setBusy(true)
      const r = button.current!.getBoundingClientRect()
      void p.onFire({ x: r.left + 24, y: r.top + r.height / 2 }).finally(() => setBusy(false))
    }, HOLD_MS)
  }
  const stop = () => {
    if (!holding) return
    window.clearTimeout(timer.current)
    setHolding(false)
    p.onCharge(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const what = p.count === 0 ? 'this empty folder' : p.count === 1 ? '1 note' : `${p.count} notes`
  return (
    <div className="vaporize-bar">
      <button
        ref={button}
        className={`vaporize${holding ? ' holding' : ''}`}
        style={{ ['--hold' as string]: `${HOLD_MS}ms` }}
        disabled={busy}
        aria-label={`Vaporize ${p.label}: press and hold to delete ${what} for good`}
        title="Press and hold"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          start()
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault()
            start()
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') stop()
        }}
        onBlur={stop}
      >
        <span className="fill" aria-hidden />
        <ZapIcon width={16} height={16} />
        <span className="name">{busy ? 'Vaporizing…' : holding ? 'Keep holding…' : `Vaporize ${p.label}`}</span>
        <span className="count">{p.count}</span>
      </button>
    </div>
  )
}
