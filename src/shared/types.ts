export type NoteFormat = 'md' | 'txt'
export type ThemePref = 'system' | 'light' | 'dark'

export interface NoteMeta {
  /** File name inside the notes folder, e.g. "Groceries.md". Stable id. */
  id: string
  title: string
  format: NoteFormat
  /** Folder path relative to the notes folder, "" for the top level. */
  folder: string
  /** Last modified, ms since epoch. */
  updatedAt: number
  /** First line or two of body text, for the list. */
  preview: string
}

export interface FolderInfo {
  /** Path relative to the notes folder with "/" separators, e.g. "Work/Clients". */
  path: string
  name: string
  /** Notes directly inside this folder. */
  count: number
}

export interface Note extends NoteMeta {
  body: string
}

export interface Settings {
  notesDir: string
  defaultFormat: NoteFormat
  theme: ThemePref
  sttModel: string
  llmModel: string
  /** Path to a user-supplied .gguf, used when llmModel === 'custom'. */
  customLlmPath: string
  micDeviceId: string
  sidebarOpen: boolean
  /** Folder the sidebar shows; null means all notes. New notes go here. */
  folder: string | null
  defaultSkill: string
}

export type ModelKind = 'stt' | 'llm'

export interface ModelInfo {
  id: string
  kind: ModelKind
  name: string
  detail: string
  sizeMB: number
  installed: boolean
  /** Speech models only: relative speed and accuracy on this kind of computer, 1 (lowest) to 5. */
  speed?: number
  accuracy?: number
  /** Speech models only: a short name for the languages it understands, and the full list. */
  languages?: string
  languageList?: string[]
}

export interface DownloadProgress {
  id: string
  received: number
  total: number
  done: boolean
  error?: string
}

export interface Skill {
  /** File name stem, e.g. "clean-up". */
  id: string
  name: string
  description: string
  instructions: string
  builtIn: boolean
  /** A user copy that replaces a built-in skill of the same id. */
  edited?: boolean
}

export type SttEvent =
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'level'; value: number }
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'stopped' }

export type LlmEvent =
  | { type: 'token'; runId: string; text: string }
  | { type: 'status'; runId: string; message: string }
  | { type: 'done'; runId: string; text: string }
  | { type: 'error'; runId: string; message: string }

export interface VoteApi {
  platform: string
  /** Put text on the system clipboard (through the main process; the page has no clipboard permission). */
  copyText(text: string): Promise<void>
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
    chooseNotesDir(): Promise<Settings | null>
    chooseCustomModel(): Promise<Settings | null>
  }
  notes: {
    list(): Promise<NoteMeta[]>
    read(id: string): Promise<Note>
    create(format?: NoteFormat, folder?: string): Promise<Note>
    save(id: string, body: string): Promise<NoteMeta>
    rename(id: string, title: string): Promise<NoteMeta>
    setFormat(id: string, format: NoteFormat): Promise<NoteMeta>
    remove(id: string): Promise<void>
    reveal(id: string): Promise<void>
    move(id: string, folder: string): Promise<NoteMeta>
    folders(): Promise<FolderInfo[]>
    createFolder(name: string, parent?: string): Promise<string>
    renameFolder(folder: string, name: string): Promise<string>
    removeFolder(folder: string): Promise<void>
    /** Delete every note in a folder for good, and the folders that leaves empty; null = every note. Returns the note count. */
    vaporize(folder: string | null): Promise<number>
    onChanged(cb: () => void): () => void
  }
  models: {
    list(): Promise<ModelInfo[]>
    download(id: string): Promise<void>
    cancel(id: string): Promise<void>
    remove(id: string): Promise<void>
    onProgress(cb: (p: DownloadProgress) => void): () => void
  }
  skills: {
    list(): Promise<Skill[]>
    save(skill: Omit<Skill, 'builtIn'> & { id?: string }): Promise<Skill>
    remove(id: string): Promise<void>
    openFolder(): Promise<void>
  }
  stt: {
    start(sampleRate: number): Promise<void>
    audio(samples: Float32Array): void
    stop(): Promise<void>
    onEvent(cb: (e: SttEvent) => void): () => void
  }
  llm: {
    run(runId: string, skillId: string, text: string): Promise<string>
    cancel(runId: string): Promise<void>
    onEvent(cb: (e: LlmEvent) => void): () => void
  }
}
