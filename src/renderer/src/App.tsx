import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DownloadProgress, FolderInfo, ModelInfo, NoteFormat, NoteMeta, Settings as S, Skill } from '@shared/types'
import { isUntitled, titleFromText } from '@shared/text'
import { zap } from './zap'
import { startCapture, type Capture } from './audio'
import { clock } from './time'
import { Sidebar } from './components/Sidebar'
import { Editor } from './components/Editor'
import { Settings, type SettingsTab } from './components/Settings'
import { EyeIcon, MoreIcon, NewIcon, PenIcon, SidebarIcon, SkillIcon, SlidersIcon } from './components/Icons'

const vote = window.vote
const isMac = vote.platform === 'darwin'
/** Holding the record shortcut at least this long makes it hold-to-talk; shorter is a tap. */
const HOLD_MS = 350
const recordKeys = isMac ? '⌘Space' : 'Ctrl+Space'

interface Current {
  id: string
  title: string
  format: NoteFormat
  body: string
}

interface Run {
  runId: string
  skillName: string
  status: string
  prefix: string
  suffix: string
  streamed: string
}

interface Toast {
  text: string
  action?: { label: string; run(): void }
}

type RecState = 'idle' | 'starting' | 'on' | 'stopping'

/** Strip Electron's "Error invoking remote method 'x': Error: " wrapper. */
function message(err: unknown): string {
  return String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
}

export function App() {
  const [settings, setSettings] = useState<S | null>(null)
  const [notes, setNotes] = useState<NoteMeta[]>([])
  const [folders, setFolders] = useState<FolderInfo[]>([])
  const [current, setCurrent] = useState<Current | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [preview, setPreview] = useState(false)
  const [rec, setRec] = useState<RecState>('idle')
  const [partial, setPartial] = useState('')
  const [elapsed, setElapsed] = useState(0)
  /** True while recording only for as long as the shortcut is held down. */
  const [holdToTalk, setHoldToTalk] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({})
  const [skills, setSkills] = useState<Skill[]>([])
  const [sheet, setSheet] = useState<SettingsTab | null>(null)
  const [menuOpen, setMenuOpen] = useState<null | 'skills' | 'more'>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const [hasSelection, setHasSelection] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const recordRef = useRef<HTMLButtonElement>(null)
  const captureRef = useRef<Capture | null>(null)
  /** True from the moment a recording starts until the microphone and speech model are both running. */
  const startingRef = useRef(false)
  /** A stop asked for while still starting; honoured as soon as the recording is up. */
  const stopWhenReady = useRef(false)
  /** The record shortcut is down: when, and the timer that turns a press into hold-to-talk. */
  const shortcutRef = useRef<{ at: number; timer: number } | null>(null)
  const currentRef = useRef<Current | null>(null)
  const savedRef = useRef<{ id: string; body: string } | null>(null)
  /** Count of in-flight renames/moves of the open note's file. */
  const pathChanging = useRef(0)
  /** True while the Vaporize animation runs. */
  const vaporizing = useRef(false)
  const firstFinal = useRef(true)
  const cancelled = useRef(false)
  const toastTimer = useRef<number>(0)

  currentRef.current = current

  // ── Loading ────────────────────────────────────────────
  const refreshNotes = useCallback(async () => {
    const [n, f] = await Promise.all([vote.notes.list(), vote.notes.folders()])
    setNotes(n)
    setFolders(f)
  }, [])
  const refreshModels = useCallback(async () => setModels(await vote.models.list()), [])
  const refreshSkills = useCallback(async () => setSkills(await vote.skills.list()), [])

  const showToast = useCallback((t: Toast, ms = 5000) => {
    window.clearTimeout(toastTimer.current)
    setToast(t)
    toastTimer.current = window.setTimeout(() => setToast(null), ms)
  }, [])

  useEffect(() => {
    void (async () => {
      const s = await vote.settings.get()
      setSettings(s)
      const [list, f] = await Promise.all([vote.notes.list(), vote.notes.folders()])
      setNotes(list)
      setFolders(f)
      // Open the newest note in the folder the sidebar shows (or overall).
      const view = s.folder
      const first =
        view === null ? list[0] : list.find((n) => n.folder === view || n.folder.startsWith(`${view}/`))
      if (first ?? list[0]) await openNote((first ?? list[0]).id)
    })()
    void refreshModels()
    void refreshSkills()
    // While notes are being vaporized the list holds still, so the animation can sweep it.
    const offNotes = vote.notes.onChanged(() => {
      if (!vaporizing.current) void refreshNotes()
    })
    const offProgress = vote.models.onProgress((p) => {
      setDownloads((d) => ({ ...d, [p.id]: p }))
      if (p.done) void refreshModels()
    })
    return () => {
      offNotes()
      offProgress()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Saving ─────────────────────────────────────────────
  const flush = useCallback(async () => {
    const c = currentRef.current
    if (!c) return
    // A rename or move is in flight: the file name is changing, so save after it lands.
    if (pathChanging.current > 0) {
      window.setTimeout(() => void flush(), 150)
      return
    }
    const saved = savedRef.current
    if (saved && saved.id === c.id && saved.body === c.body) return
    savedRef.current = { id: c.id, body: c.body }
    await vote.notes.save(c.id, c.body)
    void refreshNotes()
  }, [refreshNotes])

  useEffect(() => {
    if (!current) return
    const t = window.setTimeout(() => void flush(), 500)
    return () => window.clearTimeout(t)
  }, [current?.body, current?.id, flush])

  useEffect(() => {
    const onUnload = () => void flush()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [flush])

  const applyMeta = useCallback((meta: NoteMeta) => {
    // Update the ref now, not on the next render: flush() reads it, and saving
    // under the old file name would recreate the file that was just renamed.
    if (currentRef.current) {
      currentRef.current = { ...currentRef.current, id: meta.id, title: meta.title, format: meta.format }
    }
    setCurrent((c) => (c ? { ...c, id: meta.id, title: meta.title, format: meta.format } : c))
    setTitleDraft(meta.title)
    if (savedRef.current) savedRef.current = { ...savedRef.current, id: meta.id }
  }, [])

  /** Run a call that changes the open note's file path; saves wait until it lands. */
  const changePath = useCallback(
    async (call: () => Promise<NoteMeta>) => {
      pathChanging.current++
      try {
        applyMeta(await call())
      } finally {
        pathChanging.current--
      }
    },
    [applyMeta]
  )

  /** Give an "Untitled" note a name from its first words. */
  const autoTitle = useCallback(async () => {
    const c = currentRef.current
    if (!c || !isUntitled(c.title) || !c.body.trim()) return
    await flush()
    await changePath(() => vote.notes.rename(c.id, titleFromText(c.body)))
    void refreshNotes()
  }, [flush, changePath, refreshNotes])

  // ── Notes ──────────────────────────────────────────────
  async function openNote(id: string) {
    if (captureRef.current) await stopRecording()
    // Leaving an "Untitled" note you typed in: name it from its first line.
    if (currentRef.current && currentRef.current.id !== id) await autoTitle()
    await flush()
    const n = await vote.notes.read(id)
    savedRef.current = { id: n.id, body: n.body }
    setCurrent({ id: n.id, title: n.title, format: n.format, body: n.body })
    setTitleDraft(n.title)
    setPreview(n.format === 'md' && n.body.trim().length > 0)
    setPartial('')
  }

  async function newNote(): Promise<Current> {
    if (captureRef.current) await stopRecording()
    await autoTitle()
    await flush()
    const n = await vote.notes.create(undefined, settings?.folder ?? '')
    const c = { id: n.id, title: n.title, format: n.format, body: '' }
    savedRef.current = { id: n.id, body: '' }
    setCurrent(c)
    currentRef.current = c
    setTitleDraft(n.title)
    setPreview(false)
    void refreshNotes()
    requestAnimationFrame(() => textareaRef.current?.focus())
    return c
  }

  async function commitTitle() {
    const c = currentRef.current
    if (!c) return
    const next = titleDraft.trim()
    if (!next || next === c.title) {
      setTitleDraft(c.title)
      return
    }
    await flush()
    await changePath(() => vote.notes.rename(c.id, next))
    void refreshNotes()
  }

  async function deleteNote() {
    const c = currentRef.current
    if (!c) return
    if (captureRef.current) await stopRecording()
    await vote.notes.remove(c.id)
    savedRef.current = null
    setCurrent(null)
    const list = await vote.notes.list()
    setNotes(list)
    if (list[0]) await openNote(list[0].id)
    showToast({ text: `Moved "${c.title}" to the ${isMac ? 'Trash' : 'Recycle Bin'}.` })
  }

  // ── Folders ────────────────────────────────────────────
  const currentFolder = current ? (current.id.includes('/') ? current.id.slice(0, current.id.lastIndexOf('/')) : '') : ''

  /** Show a folder in the sidebar (null = all notes); open its newest note if the current one is elsewhere. */
  async function pickFolder(folder: string | null) {
    setSettings(await vote.settings.set({ folder }))
    const c = currentRef.current
    const inside = (id: string) => {
      const f = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : ''
      return folder === null || f === folder || f.startsWith(`${folder}/`)
    }
    if (c && inside(c.id)) return
    const list = await vote.notes.list()
    const first = list.find((n) => inside(n.id))
    if (first) await openNote(first.id)
  }

  /** After a folder was renamed or deleted on disk: reload settings, lists and the open note. */
  async function afterFolderChange() {
    setSettings(await vote.settings.get())
    await refreshNotes()
    const c = currentRef.current
    const list = await vote.notes.list()
    if (c && !list.some((n) => n.id === c.id)) {
      // The open note went to the Trash with its folder.
      savedRef.current = null
      setCurrent(null)
      currentRef.current = null
      if (list[0]) await openNote(list[0].id)
    }
  }

  /** Delete every note in a folder (null: all notes) for good, with the animation. */
  async function vaporize(folder: string | null, from: { x: number; y: number }) {
    if (run) return
    if (captureRef.current) await stopRecording()
    await flush()
    const inside = (id: string) => folder === null || id.startsWith(`${folder}/`)
    const c = currentRef.current
    const openGoes = !!c && inside(c.id)
    const targets = [
      ...document.querySelectorAll<HTMLElement>('.sidebar .note-item, .sidebar .group'),
      // The open note's title and text: not the empty page around them, nor notices above the text.
      ...(openGoes
        ? [...document.querySelectorAll<HTMLElement>('.editor .title-input, .editor .prose, .editor .body-input, .editor .md > *')]
        : [])
    ]
    if (openGoes) {
      // Nothing may save this note again once it is gone.
      currentRef.current = null
      savedRef.current = null
    }
    vaporizing.current = true
    const [restore, result] = await Promise.all([
      zap(targets, from),
      vote.notes.vaporize(folder).then(
        (n) => ({ n }),
        (err: Error) => ({ err })
      )
    ])
    vaporizing.current = false
    setSettings(await vote.settings.get())
    await refreshNotes()
    if ('err' in result) {
      if (openGoes && c) currentRef.current = c
      restore()
      showToast({ text: `Couldn't vaporize: ${result.err.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')}` })
      return
    }
    if (openGoes) {
      setCurrent(null)
      const list = await vote.notes.list()
      if (list[0]) await openNote(list[0].id)
    }
    // Let React drop the swept elements before un-hiding whatever is left.
    requestAnimationFrame(restore)
    const n = result.n
    showToast({ text: n === 0 ? 'Folder vaporized' : n === 1 ? '1 note vaporized' : `${n} notes vaporized` })
  }

  /** Put a note's text on the clipboard: what is on screen for the open note, the saved file for others. */
  async function copyNote(id: string): Promise<boolean> {
    try {
      const c = currentRef.current
      const body = c && c.id === id ? c.body : (await vote.notes.read(id)).body
      if (!body.trim()) {
        showToast({ text: 'This note is empty.' })
        return false
      }
      await vote.copyText(body)
      showToast({ text: 'Copied to the clipboard.' })
      return true
    } catch (err) {
      showToast({ text: `Couldn't copy: ${message(err)}` })
      return false
    }
  }

  async function moveNote(folder: string) {
    const c = currentRef.current
    if (!c) return
    await flush()
    await changePath(() => vote.notes.move(c.id, folder))
    await refreshNotes()
    const name = folder ? (folders.find((f) => f.path === folder)?.name ?? folder) : 'No folder'
    const view = settings?.folder ?? null
    const hidden = view !== null && folder !== view && !folder.startsWith(`${view}/`)
    showToast({
      text: folder ? `Moved to ${name}.` : 'Moved out of the folder.',
      action: hidden ? { label: 'Show', run: () => void pickFolder(folder || null).then(() => setToast(null)) } : undefined
    })
  }

  // ── Recording ──────────────────────────────────────────
  const sttReady = models.find((m) => m.id === settings?.sttModel)?.installed ?? false

  const appendFinal = useCallback((text: string) => {
    setCurrent((c) => {
      if (!c) return c
      let body = c.body
      if (!body.trim()) body = text
      else if (firstFinal.current) body = `${body.replace(/\s+$/, '')}\n\n${text}`
      else body = `${body}${/\s$/.test(body) ? '' : ' '}${text}`
      firstFinal.current = false
      return { ...c, body }
    })
    setPartial('')
  }, [])

  async function stopRecording() {
    const cap = captureRef.current
    if (!cap) return
    captureRef.current = null
    setRec('stopping')
    cap.stop()
    recordRef.current?.style.setProperty('--level', '0')
    try {
      await vote.stt.stop()
    } finally {
      setRec('idle')
      setPartial('')
      // Let the last final land in state before saving and naming.
      setTimeout(() => {
        void flush().then(autoTitle)
      }, 0)
    }
  }

  async function startRecording() {
    if (!settings || rec !== 'idle' || run) return
    if (!sttReady) {
      setSheet('models')
      showToast({ text: 'Download a speech model to start recording.' })
      return
    }
    startingRef.current = true
    stopWhenReady.current = false
    if (!currentRef.current) await newNote()
    setPreview(false)
    setRec('starting')
    firstFinal.current = true
    const queue: Float32Array[] = []
    let ready = false
    try {
      const cap = await startCapture(
        settings.micDeviceId,
        (chunk) => (ready ? vote.stt.audio(chunk) : queue.push(chunk)),
        (level) => recordRef.current?.style.setProperty('--level', level.toFixed(3))
      )
      captureRef.current = cap
      await vote.stt.start(cap.sampleRate)
      ready = true
      queue.splice(0).forEach((c) => vote.stt.audio(c))
      setElapsed(0)
      setRec('on')
      startingRef.current = false
      if (stopWhenReady.current) {
        stopWhenReady.current = false
        void stopRecording()
      }
    } catch (err) {
      startingRef.current = false
      stopWhenReady.current = false
      captureRef.current?.stop()
      captureRef.current = null
      setRec('idle')
      const m = message(err)
      showToast(
        {
          text: /Permission|NotAllowed/i.test(m)
            ? 'Nota breve can’t use the microphone. Allow it in your system privacy settings.'
            : m
        },
        8000
      )
    }
  }

  /** Stop now, or as soon as a recording that is still starting is up. */
  function requestStop() {
    if (startingRef.current) stopWhenReady.current = true
    else void stopRecording()
  }

  const toggleRecord = () => (startingRef.current || captureRef.current ? requestStop() : void startRecording())

  /**
   * The record shortcut (⌘Space, Ctrl+Space). A tap starts recording that runs
   * until the next tap; holding it records only until it is let go.
   */
  function recordShortcutDown() {
    if (run || shortcutRef.current) return
    if (startingRef.current || captureRef.current) {
      requestStop()
      return
    }
    const timer = window.setTimeout(() => setHoldToTalk(true), HOLD_MS)
    shortcutRef.current = { at: performance.now(), timer }
    void startRecording()
  }

  function recordShortcutUp() {
    const press = shortcutRef.current
    if (!press) return
    shortcutRef.current = null
    window.clearTimeout(press.timer)
    setHoldToTalk(false)
    if (performance.now() - press.at >= HOLD_MS) requestStop()
  }

  useEffect(() => {
    return vote.stt.onEvent((e) => {
      if (e.type === 'partial') setPartial(e.text)
      else if (e.type === 'final') appendFinal(e.text)
      else if (e.type === 'error') {
        showToast({ text: e.message }, 8000)
        void stopRecording()
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appendFinal])

  useEffect(() => {
    if (rec !== 'on') return
    const start = Date.now()
    const t = window.setInterval(() => setElapsed(Date.now() - start), 250)
    return () => window.clearInterval(t)
  }, [rec])

  // ── Skills ─────────────────────────────────────────────
  const llmReady =
    settings?.llmModel === 'custom'
      ? !!settings.customLlmPath
      : (models.find((m) => m.id === settings?.llmModel)?.installed ?? false)

  async function runSkill(skill: Skill) {
    setMenuOpen(null)
    const c = currentRef.current
    if (!c || !c.body.trim()) {
      showToast({ text: 'Record or type something first, then run a skill.' })
      return
    }
    if (!llmReady) {
      showToast({
        text: 'Skills need a language model.',
        action: { label: 'Get one', run: () => setSheet('models') }
      })
      return
    }
    if (captureRef.current) await stopRecording()
    await flush()
    const before = currentRef.current!
    const ta = textareaRef.current
    const sel =
      !preview && ta && ta.selectionEnd > ta.selectionStart && before.body.slice(ta.selectionStart, ta.selectionEnd).trim()
        ? [ta.selectionStart, ta.selectionEnd]
        : [0, before.body.length]
    const input = before.body.slice(sel[0], sel[1])
    const runId = crypto.randomUUID()
    cancelled.current = false
    setRun({
      runId,
      skillName: skill.name,
      status: 'Starting',
      prefix: before.body.slice(0, sel[0]),
      suffix: before.body.slice(sel[1]),
      streamed: ''
    })
    try {
      const out = await vote.llm.run(runId, skill.id, input)
      if (cancelled.current) {
        showToast({ text: 'Stopped. Your note is unchanged.' })
        return
      }
      if (!out.trim()) {
        showToast({ text: 'The model returned no text. Try again, or pick another model in Settings.' })
        return
      }
      const whole = sel[0] === 0 && sel[1] === before.body.length
      const body = whole ? `${out}\n` : `${before.body.slice(0, sel[0])}${out}${before.body.slice(sel[1])}`
      setCurrent((cur) => (cur ? { ...cur, body } : cur))
      currentRef.current = { ...before, body }
      await flush()
      if (before.format === 'txt') await changePath(() => vote.notes.setFormat(before.id, 'md'))
      const heading = out.match(/^#\s+(.+)$/m)?.[1]
      const c2 = currentRef.current!
      if (heading && isUntitled(c2.title)) await changePath(() => vote.notes.rename(c2.id, heading))
      void refreshNotes()
      setPreview(true)
      showToast(
        {
          text: `Applied ${skill.name}.`,
          action: {
            label: 'Undo',
            run: () => {
              setCurrent((cur) => (cur ? { ...cur, body: before.body } : cur))
              setPreview(false)
              setToast(null)
            }
          }
        },
        10000
      )
    } catch (err) {
      if (!cancelled.current) showToast({ text: message(err) }, 8000)
    } finally {
      setRun(null)
    }
  }

  useEffect(() => {
    return vote.llm.onEvent((e) => {
      setRun((r) => {
        if (!r || r.runId !== e.runId) return r
        if (e.type === 'token') return { ...r, streamed: r.streamed + e.text }
        if (e.type === 'status') return { ...r, status: e.message }
        return r
      })
    })
  }, [])

  function cancelRun() {
    if (!run) return
    cancelled.current = true
    void vote.llm.cancel(run.runId)
  }

  // ── Settings ───────────────────────────────────────────
  const changeSettings = useCallback(async (patch: Partial<S>) => {
    setSettings(await vote.settings.set(patch))
  }, [])

  async function settingsReplaced(s: S) {
    setSettings(s)
    const list = await vote.notes.list()
    setNotes(list)
    if (currentRef.current && !list.some((n) => n.id === currentRef.current!.id)) {
      savedRef.current = null
      setCurrent(null)
      if (list[0]) await openNote(list[0].id)
    }
  }

  const sidebarOpen = settings?.sidebarOpen ?? true
  const toggleSidebar = () => void changeSettings({ sidebarOpen: !sidebarOpen })

  // ── Keyboard ───────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey
      if (e.key === 'Escape') {
        if (menuOpen) setMenuOpen(null)
        else if (run) cancelRun()
        return
      }
      if (!mod || e.altKey) return
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault()
        if (!e.repeat && !e.shiftKey) recordShortcutDown()
        return
      }
      const k = e.key.toLowerCase()
      const map: Record<string, () => void> = {
        n: () => void newNote(),
        '\\': toggleSidebar,
        ',': () => setSheet((s) => (s ? null : 'general')),
        e: () => current?.format === 'md' && !run && rec === 'idle' && setPreview((p) => !p),
        k: () => setMenuOpen((o) => (o === 'skills' ? null : 'skills')),
        backspace: () => e.shiftKey && void deleteNote()
      }
      if (k === 'backspace' && !e.shiftKey) return
      if (map[k]) {
        e.preventDefault()
        map[k]()
      }
    }
    // macOS drops the Space key-up while ⌘ is held, so letting go of either key ends a hold.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === (isMac ? 'Meta' : 'Control')) recordShortcutUp()
    }
    // A hold can't end with a key-up the window never sees.
    const onBlur = () => recordShortcutUp()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  })

  // Track whether the user has text selected, so skills can run on just that.
  useEffect(() => {
    const onSel = () => {
      const ta = textareaRef.current
      setHasSelection(!!ta && document.activeElement === ta && ta.selectionEnd > ta.selectionStart)
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [])

  // ── Render ─────────────────────────────────────────────
  const shownBody = run ? `${run.prefix}${run.streamed}${run.suffix}` : (current?.body ?? '')
  const sttEntry = models.find((m) => m.id === settings?.sttModel)
  const sttDl = settings ? downloads[settings.sttModel] : undefined

  const notice = useMemo(() => {
    if (!settings || !sttEntry || sttEntry.installed) return null
    const busy = sttDl && !sttDl.done
    const pct = busy && sttDl.total ? Math.round((sttDl.received / sttDl.total) * 100) : 0
    return (
      <div className="notice">
        <p>
          <strong>One step before you record.</strong> Nota breve turns speech into text on this computer, so it needs a
          speech model. {sttEntry.name} is {sttEntry.sizeMB} MB.
        </p>
        {busy ? (
          <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${pct}%` }} />
          </div>
        ) : (
          <div className="row">
            <button className="btn primary" onClick={() => vote.models.download(sttEntry.id)}>
              Download {sttEntry.name}
            </button>
            <button className="btn ghost" onClick={() => setSheet('models')}>
              See all models
            </button>
          </div>
        )}
        {sttDl?.error && sttDl.error !== 'Cancelled' && (
          <p style={{ marginTop: 10 }}>Download failed: {sttDl.error}. Check your connection and try again.</p>
        )}
      </div>
    )
  }, [settings, sttEntry, sttDl])

  if (!settings) return null

  const recording = rec !== 'idle'
  const defaultSkill = skills.find((s) => s.id === settings.defaultSkill) ?? skills[0]

  return (
    <div className={`app platform-${vote.platform}`}>
      <header className={`header${scrolled ? ' scrolled' : ''}`}>
        <button
          className="icon-btn"
          onClick={toggleSidebar}
          aria-pressed={sidebarOpen}
          aria-label={sidebarOpen ? 'Hide notes' : 'Show notes'}
          title={`${sidebarOpen ? 'Hide' : 'Show'} notes (${isMac ? '⌘' : 'Ctrl+'}\\)`}
        >
          <SidebarIcon />
        </button>
        <button
          className="icon-btn"
          onClick={() => void newNote()}
          aria-label="New note"
          title={`New note (${isMac ? '⌘' : 'Ctrl+'}N)`}
        >
          <NewIcon />
        </button>
        <div className="spacer" />
        {current?.format === 'md' && (
          <button
            className="icon-btn"
            onClick={() => setPreview((p) => !p)}
            disabled={recording || !!run}
            aria-label={preview ? 'Edit text' : 'Show formatted'}
            title={`${preview ? 'Edit text' : 'Show formatted'} (${isMac ? '⌘' : 'Ctrl+'}E)`}
          >
            {preview ? <PenIcon /> : <EyeIcon />}
          </button>
        )}
        <button
          className="text-btn"
          onClick={() => setMenuOpen((o) => (o === 'skills' ? null : 'skills'))}
          disabled={!!run || !current}
          aria-haspopup="menu"
          aria-expanded={menuOpen === 'skills'}
          title={`Skills (${isMac ? '⌘' : 'Ctrl+'}K)`}
        >
          <SkillIcon />
          Skills
        </button>
        <button
          className="icon-btn"
          onClick={() => setMenuOpen((o) => (o === 'more' ? null : 'more'))}
          disabled={!current}
          aria-haspopup="menu"
          aria-expanded={menuOpen === 'more'}
          aria-label="More"
        >
          <MoreIcon />
        </button>
        <button
          className="icon-btn"
          onClick={() => setSheet('general')}
          aria-label="Settings"
          title={`Settings (${isMac ? '⌘' : 'Ctrl+'},)`}
        >
          <SlidersIcon />
        </button>
        {rec === 'on' && (
          <span className="timer">
            {holdToTalk && <span className="hint">Release to stop</span>}
            {clock(elapsed)}
          </span>
        )}
        <button
          ref={recordRef}
          className={`record${recording ? ' on' : ''}${rec === 'starting' || rec === 'stopping' ? ' busy' : ''}`}
          onClick={toggleRecord}
          disabled={!!run}
          aria-pressed={recording}
          aria-label={recording ? 'Stop recording' : 'Record'}
          title={
            recording
              ? holdToTalk
                ? `Recording while ${recordKeys} is held`
                : `Stop (${recordKeys})`
              : `Record (${recordKeys}). Hold ${recordKeys} to record only while it is held.`
          }
        >
          <span className="ring">
            <span className="dot" />
          </span>
        </button>
      </header>

      <div className="body">
        <Sidebar
          open={sidebarOpen}
          notes={notes}
          folders={folders}
          folder={settings.folder}
          activeId={current?.id ?? null}
          onFolder={(f) => void pickFolder(f)}
          onCreateFolder={async (name) => {
            const path = await vote.notes.createFolder(name)
            await refreshNotes()
            await pickFolder(path)
          }}
          onRenameFolder={async (folder, name) => {
            await flush()
            const next = await vote.notes.renameFolder(folder, name)
            // Keep the open note open: its path changed along with the folder's.
            const c = currentRef.current
            if (c && c.id.startsWith(`${folder}/`)) {
              const id = next + c.id.slice(folder.length)
              setCurrent({ ...c, id })
              currentRef.current = { ...c, id }
              if (savedRef.current) savedRef.current = { ...savedRef.current, id }
            }
            await afterFolderChange()
          }}
          onDeleteFolder={async (folder) => {
            if (captureRef.current) await stopRecording()
            await flush()
            await vote.notes.removeFolder(folder)
            await afterFolderChange()
            showToast({ text: `Moved the folder to the ${isMac ? 'Trash' : 'Recycle Bin'}.` })
          }}
          onVaporize={vaporize}
          onNew={() => void newNote()}
          onCopy={copyNote}
          onOpen={(id) => {
            void openNote(id)
            if (window.innerWidth <= 560) void changeSettings({ sidebarOpen: false })
          }}
        />
        {current ? (
          <Editor
            // An "Untitled" name shows as a placeholder, so typing a title replaces it.
            title={isUntitled(titleDraft) ? '' : titleDraft}
            titlePlaceholder={isUntitled(titleDraft) ? titleDraft : 'Untitled'}
            body={shownBody}
            partial={partial}
            recording={recording}
            streaming={!!run}
            preview={preview && current.format === 'md'}
            markdown={current.format === 'md'}
            notice={notice}
            textareaRef={textareaRef}
            onTitle={setTitleDraft}
            onTitleCommit={() => void commitTitle()}
            onBody={(body) => setCurrent((c) => (c ? { ...c, body } : c))}
            onScrolled={setScrolled}
            working={
              run && (
                <div className="working" role="status">
                  <span className="spin" />
                  <span>
                    {run.skillName}: {run.status}
                  </span>
                  <button className="btn ghost" onClick={cancelRun}>
                    Stop
                  </button>
                </div>
              )
            }
          />
        ) : (
          <div className="editor">
            <div className="page">
              {notice}
              <p className="list-empty" style={{ padding: 0 }}>
                Press record or {recordKeys} to start a new note, or create one with {isMac ? '⌘' : 'Ctrl+'}N.
              </p>
            </div>
          </div>
        )}

        {menuOpen && (
          <>
            <div className="scrim" onClick={() => setMenuOpen(null)} />
            {menuOpen === 'skills' ? (
              <div className="popover" role="menu">
                <div className="hint">{hasSelection && !preview ? 'Rewrite the selected text' : 'Rewrite this note'}</div>
                {[defaultSkill, ...skills.filter((s) => s !== defaultSkill)].filter(Boolean).map((s, i) => (
                  <button
                    key={s.id}
                    className="menu-item"
                    role="menuitem"
                    autoFocus={i === 0}
                    onClick={() => void runSkill(s)}
                  >
                    <div className="n">{s.name}</div>
                    <div className="d">{s.description}</div>
                  </button>
                ))}
                <div className="menu-sep" />
                <button
                  className="menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(null)
                    setSheet('skills')
                  }}
                >
                  <div className="n">Manage skills</div>
                </button>
              </div>
            ) : (
              current && (
                <div className="popover narrow" role="menu">
                  <button
                    className="menu-item"
                    role="menuitem"
                    autoFocus
                    onClick={() => {
                      setMenuOpen(null)
                      void vote.notes.reveal(current.id)
                    }}
                  >
                    <div className="n">Show in {isMac ? 'Finder' : 'Explorer'}</div>
                  </button>
                  <button
                    className="menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      void deleteNote()
                    }}
                  >
                    <div className="n">Delete note</div>
                    <div className="d">Moves the file to the {isMac ? 'Trash' : 'Recycle Bin'}.</div>
                  </button>
                  <div className="menu-sep" />
                  <div className="hint">Move to</div>
                  {[{ path: '', name: 'No folder' }, ...folders].map((f) => {
                    const here = currentFolder === f.path
                    return (
                      <button
                        key={f.path || '.'}
                        className="menu-item move"
                        role="menuitemradio"
                        aria-checked={here}
                        disabled={here}
                        style={{ paddingLeft: 10 + (f.path ? (f.path.split('/').length - 1) * 12 : 0) }}
                        onClick={() => {
                          setMenuOpen(null)
                          void moveNote(f.path)
                        }}
                      >
                        <div className="n">{f.name}</div>
                      </button>
                    )
                  })}
                </div>
              )
            )}
          </>
        )}

        {sheet && (
          <Settings
            tab={sheet}
            settings={settings}
            models={models}
            downloads={downloads}
            skills={skills}
            onTab={setSheet}
            onClose={() => setSheet(null)}
            onChange={(p) => void changeSettings(p)}
            onSettings={(s) => void settingsReplaced(s)}
            onSkillsChanged={() => void refreshSkills()}
          />
        )}

        {toast && (
          <div className={`toast${toast.action ? '' : ' plain'}`} role="status">
            <span>{toast.text}</span>
            {toast.action && <button onClick={toast.action.run}>{toast.action.label}</button>}
          </div>
        )}
      </div>
    </div>
  )
}
