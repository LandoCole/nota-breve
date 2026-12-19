import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  session,
  shell,
  systemPreferences
} from 'electron'
import { existsSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import type { NoteFormat, Settings } from '../shared/types'
import { getSettings, setSettings } from './settings'
import { NotesStore, assertFolder } from './notes'
import { SkillsStore } from './skills'
import { paths } from './paths'
import { cancelDownload, downloadModel, listModels, llmPath, removeModel } from './models'
import { SttHost } from './stt-host'
import { LlmEngine } from './llm'
import { migrateFromOldNames } from './migrate'

/**
 * Move a file or folder to the Trash / Recycle Bin. On iCloud-synced folders
 * the system call can stall, fail, or finish late, so give it a time limit
 * and judge by whether the item actually left.
 */
async function toTrash(path: string): Promise<void> {
  const LIMIT_MS = 8000
  let timer: NodeJS.Timeout | undefined
  const outcome = await Promise.race([
    shell.trashItem(path).then(
      () => null,
      (err: Error) => err
    ),
    new Promise<'timeout'>((r) => (timer = setTimeout(() => r('timeout'), LIMIT_MS)))
  ])
  clearTimeout(timer)
  if (outcome === null || !existsSync(path)) return
  throw outcome === 'timeout'
    ? new Error(`The ${process.platform === 'darwin' ? 'Trash' : 'Recycle Bin'} did not respond. Try again in a moment.`)
    : outcome
}

app.setName('Nota breve')
// Windows groups taskbar buttons and notifications by this id (else "electron.app.Electron").
if (process.platform === 'win32') app.setAppUserModelId('org.notabrevis.app')

/** The app icon. Packaged builds embed it in the bundle/exe; this copy covers dev and window icons. */
const appIcon = () => nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'icon.png'))

// Development aid: NOTA_FAKE_MIC=/path/to/file.wav feeds a recording in as the
// microphone, so the full record → transcribe path can be tested hands-free.
const fakeMic = !app.isPackaged ? process.env.NOTA_FAKE_MIC : undefined
// Development aid: NOTA_USER_DATA points the app at a separate profile (settings,
// notes folder, skills), so tests never touch real notes.
if (!app.isPackaged && process.env.NOTA_USER_DATA) {
  app.setPath('userData', process.env.NOTA_USER_DATA)
} else {
  migrateFromOldNames()
}
// Development aid: NOTA_DEBUG_PORT opens Chrome DevTools Protocol for scripted UI tests.
if (!app.isPackaged && process.env.NOTA_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.NOTA_DEBUG_PORT)
}
if (fakeMic) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', fakeMic)
  // The audio service sandbox cannot read the file otherwise. Dev testing only.
  app.commandLine.appendSwitch('no-sandbox')
}

let win: BrowserWindow | null = null
const notes = new NotesStore(getSettings().notesDir)
const skills = new SkillsStore(paths.builtInSkills, paths.userSkills)
const llm = new LlmEngine()
const stt = new SttHost((e) => win?.webContents.send('stt:event', e))
let watcher: FSWatcher | null = null

const isMac = process.platform === 'darwin'

/** Colors the native window chrome uses; must match the renderer's paper tone. */
function chrome(): { bg: string; fg: string } {
  return nativeTheme.shouldUseDarkColors
    ? { bg: '#191918', fg: '#ECECE8' }
    : { bg: '#F6F6F5', fg: '#1D1D1C' }
}

function applyTheme(theme: Settings['theme']): void {
  nativeTheme.themeSource = theme
  updateChrome()
}

function updateChrome(): void {
  if (!win) return
  const c = chrome()
  win.setBackgroundColor(c.bg)
  if (!isMac) win.setTitleBarOverlay({ color: c.bg, symbolColor: c.fg, height: 44 })
}

function watchNotes(dir: string): void {
  watcher?.close()
  let timer: NodeJS.Timeout | null = null
  try {
    watcher = watch(dir, { recursive: true }, () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => win?.webContents.send('notes:changed'), 250)
    })
  } catch {
    watcher = null
  }
}

function createWindow(): void {
  const c = chrome()
  win = new BrowserWindow({
    width: 620,
    height: 620,
    minWidth: 380,
    minHeight: 380,
    show: false,
    title: 'Nota breve',
    // Windows and Linux show this in the taskbar; macOS uses the bundle icon.
    ...(isMac ? {} : { icon: appIcon() }),
    backgroundColor: c.bg,
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 16, y: 15 } }
      : { titleBarOverlay: { color: c.bg, symbolColor: c.fg, height: 44 } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      // Scripted UI tests drive a window that may be hidden; keep its timers and animations running.
      backgroundThrottling: app.isPackaged || !process.env.NOTA_DEBUG_PORT
    }
  })
  win.once('ready-to-show', () => win?.show())
  if (!isMac && !app.isPackaged) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win?.webContents.toggleDevTools()
    })
  }
  win.on('closed', () => (win = null))

  // Links in notes open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win?.webContents.getURL()) {
      e.preventDefault()
      if (/^https?:/i.test(url)) shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * macOS needs a menu for Cut/Copy/Paste and the app name. Shortcut keys are
 * shown here but handled by the page (registerAccelerator: false), so one
 * keyboard handler works the same on every platform. Windows and Linux get no
 * menu, which also removes Electron's default Ctrl+R reload.
 */
function buildMenu(): void {
  if (!isMac) {
    Menu.setApplicationMenu(null)
    return
  }
  const key = (accelerator: string, label: string, send: string): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator,
    registerAccelerator: false,
    click: () => win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: send, modifiers: ['meta'] })
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'File',
        submenu: [
          key('Cmd+N', 'New Note', 'N'),
          {
            label: 'Record',
            accelerator: 'Cmd+Space',
            registerAccelerator: false,
            // A tap: press and let go, so the page starts a recording that runs until the next tap.
            click: () => {
              win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space', modifiers: ['meta'] })
              win?.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space', modifiers: ['meta'] })
            }
          },
          { type: 'separator' },
          { role: 'close' }
        ]
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          key('Cmd+\\', 'Toggle Notes List', '\\'),
          key('Cmd+E', 'Toggle Formatted View', 'E'),
          key('Cmd+K', 'Skills', 'K'),
          key('Cmd+,', 'Settings', ','),
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
          ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as const])
        ]
      },
      { role: 'windowMenu' }
    ])
  )
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    const next = setSettings(patch)
    if (patch.theme) applyTheme(next.theme)
    return next
  })
  ipcMain.handle('settings:chooseNotesDir', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Choose a folder for your notes',
      defaultPath: getSettings().notesDir,
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return null
    notes.dir = r.filePaths[0]
    await notes.ensureDir()
    watchNotes(notes.dir)
    return setSettings({ notesDir: notes.dir, folder: null })
  })
  ipcMain.handle('settings:chooseCustomModel', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Choose a GGUF model',
      filters: [{ name: 'GGUF model', extensions: ['gguf'] }],
      properties: ['openFile']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return setSettings({ customLlmPath: r.filePaths[0], llmModel: 'custom' })
  })

  ipcMain.handle('notes:list', () => notes.list())
  ipcMain.handle('clipboard:writeText', (_e, text: string) => clipboard.writeText(String(text)))
  ipcMain.handle('notes:read', (_e, id: string) => notes.read(id))
  ipcMain.handle('notes:create', (_e, format?: NoteFormat, folder?: string) =>
    notes.create(format ?? getSettings().defaultFormat, folder ?? '')
  )
  ipcMain.handle('notes:save', (_e, id: string, body: string) => notes.save(id, body))
  ipcMain.handle('notes:rename', (_e, id: string, title: string) => notes.rename(id, title))
  ipcMain.handle('notes:setFormat', (_e, id: string, format: NoteFormat) =>
    notes.setFormat(id, format)
  )
  ipcMain.handle('notes:remove', async (_e, id: string) => {
    // Deleted notes go to the system Trash / Recycle Bin, so they can be restored.
    await notes.read(id) // validates the id
    await toTrash(notes.abs(id))
  })
  ipcMain.handle('notes:reveal', async (_e, id: string) => {
    await notes.read(id)
    shell.showItemInFolder(notes.abs(id))
  })
  ipcMain.handle('notes:move', (_e, id: string, folder: string) => notes.move(id, folder))
  ipcMain.handle('notes:folders', () => notes.folders())
  ipcMain.handle('notes:createFolder', (_e, name: string, parent?: string) => notes.createFolder(name, parent ?? ''))
  ipcMain.handle('notes:renameFolder', async (_e, folder: string, name: string) => {
    const next = await notes.renameFolder(folder, name)
    const s = getSettings()
    if (s.folder === folder) setSettings({ folder: next })
    return next
  })
  ipcMain.handle('notes:removeFolder', async (_e, folder: string) => {
    assertFolder(folder)
    if (!folder) throw new Error('The notes folder itself cannot be deleted here.')
    // Like notes, deleted folders go to the Trash / Recycle Bin with their notes.
    await toTrash(notes.abs(folder))
    const s = getSettings()
    if (s.folder === folder || s.folder?.startsWith(`${folder}/`)) setSettings({ folder: null })
  })

  ipcMain.handle('notes:vaporize', async (_e, folder: string | null) => {
    // Deleted for good, not sent to the Trash: vaporized notes are meant to be gone.
    const count = await notes.vaporize(folder)
    const s = getSettings()
    if (folder === null || s.folder === folder || s.folder?.startsWith(`${folder}/`)) setSettings({ folder: null })
    return count
  })

  ipcMain.handle('models:list', () => listModels())
  ipcMain.handle('models:download', (_e, id: string) => {
    void downloadModel(id, (p) => win?.webContents.send('models:progress', p))
  })
  ipcMain.handle('models:cancel', (_e, id: string) => cancelDownload(id))
  ipcMain.handle('models:remove', (_e, id: string) => removeModel(id))

  ipcMain.handle('skills:list', () => skills.list())
  ipcMain.handle('skills:save', (_e, s) => skills.save(s))
  ipcMain.handle('skills:remove', (_e, id: string) => skills.remove(id))
  ipcMain.handle('skills:openFolder', async () => {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(paths.userSkills, { recursive: true })
    await shell.openPath(paths.userSkills)
  })

  ipcMain.handle('stt:start', async (_e, sampleRate: number) => {
    if (isMac && !fakeMic && systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      const ok = await systemPreferences.askForMediaAccess('microphone')
      if (!ok) throw new Error('Nota breve needs microphone access. Turn it on in System Settings → Privacy & Security → Microphone.')
    }
    stt.start(getSettings().sttModel, sampleRate)
  })
  ipcMain.on('stt:audio', (_e, samples: Float32Array) => stt.audio(samples))
  ipcMain.handle('stt:stop', () => stt.stop())

  ipcMain.handle('llm:run', async (_e, runId: string, skillId: string, text: string) => {
    const s = getSettings()
    const modelPath = s.llmModel === 'custom' ? s.customLlmPath : llmPath(s.llmModel)
    const installed = s.llmModel === 'custom' ? !!s.customLlmPath : listModels().find((m) => m.id === s.llmModel)?.installed
    if (!modelPath || !installed) throw new Error('Download a language model in Settings to use skills.')
    const skill = await skills.get(skillId)
    if (!skill) throw new Error(`Skill not found: ${skillId}`)
    const send = (e: object) => win?.webContents.send('llm:event', { runId, ...e })
    try {
      const text_ = await llm.run(
        runId,
        modelPath,
        skill,
        text,
        (t) => send({ type: 'token', text: t }),
        (m) => send({ type: 'status', message: m })
      )
      send({ type: 'done', text: text_ })
      return text_
    } catch (err) {
      send({ type: 'error', message: (err as Error).message })
      throw err
    }
  })
  ipcMain.handle('llm:cancel', (_e, runId: string) => llm.cancel(runId))
}

app.whenReady().then(async () => {
  // Replace Electron's own branding: the About panel, and the dock icon when running unpackaged.
  app.setAboutPanelOptions({
    applicationName: 'Nota breve',
    applicationVersion: app.getVersion(),
    version: '',
    credits: 'Short notes, spoken. Open source, and everything runs on this computer.',
    copyright: 'MIT License',
    iconPath: join(app.getAppPath(), 'resources', 'icon.png')
  })
  if (isMac && !app.isPackaged) app.dock?.setIcon(appIcon())
  // Allow the microphone for our own page only; deny every other permission.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(permission === 'media' && wc === win?.webContents)
  })
  session.defaultSession.setPermissionCheckHandler((wc, permission) => {
    return permission === 'media' && wc === win?.webContents
  })

  await notes.ensureDir()
  buildMenu()
  registerIpc()
  nativeTheme.themeSource = getSettings().theme
  nativeTheme.on('updated', updateChrome)
  createWindow()
  watchNotes(notes.dir)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})

app.on('before-quit', () => {
  watcher?.close()
  stt.dispose()
  void llm.dispose()
})
