import { createWriteStream, existsSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { DownloadProgress, ModelInfo } from '../shared/types'
import { LLM_MODELS, STT_MODELS, VAD_FILE, VAD_URL, type SttCatalogEntry } from '../shared/catalog'
import { paths } from './paths'

const run = promisify(execFile)

export function sttModelDir(entry: SttCatalogEntry): string {
  return join(paths.sttModels, entry.dir)
}

export function vadPath(): string {
  return join(paths.sttModels, VAD_FILE)
}

function sttInstalled(entry: SttCatalogEntry): boolean {
  const dir = sttModelDir(entry)
  const { type: _type, ...files } = entry.engine
  return existsSync(vadPath()) && Object.values(files).every((f) => existsSync(join(dir, f)))
}

export function llmPath(id: string): string | null {
  const entry = LLM_MODELS.find((m) => m.id === id)
  return entry ? join(paths.llmModels, entry.file) : null
}

export function listModels(): ModelInfo[] {
  return [
    ...STT_MODELS.map((m) => ({
      id: m.id,
      kind: 'stt' as const,
      name: m.name,
      detail: m.detail,
      sizeMB: m.sizeMB,
      installed: sttInstalled(m),
      speed: m.speed,
      accuracy: m.accuracy,
      languages: m.languages,
      languageList: m.languageList
    })),
    ...LLM_MODELS.map((m) => ({
      id: m.id,
      kind: 'llm' as const,
      name: m.name,
      detail: m.detail,
      sizeMB: m.sizeMB,
      installed: existsSync(join(paths.llmModels, m.file))
    }))
  ]
}

const active = new Map<string, AbortController>()

/**
 * Download url to dest, resuming from dest + ".part" when a previous attempt
 * was interrupted. The finished file only appears at dest once complete.
 */
async function fetchFile(
  url: string,
  dest: string,
  signal: AbortSignal,
  onProgress: (received: number, total: number) => void
): Promise<void> {
  const part = `${dest}.part`
  let start = 0
  try {
    start = (await fs.stat(part)).size
  } catch {
    // No partial download yet.
  }
  const res = await fetch(url, {
    signal,
    redirect: 'follow',
    headers: start > 0 ? { Range: `bytes=${start}-` } : {}
  })
  if (res.status === 416) {
    // Server says the partial file is already complete.
    await fs.rename(part, dest)
    return
  }
  if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`)
  const resumed = res.status === 206
  if (!resumed) start = 0
  const total = start + Number(res.headers.get('content-length') ?? 0)
  let received = start
  let last = 0
  const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
  body.on('data', (chunk: Buffer) => {
    received += chunk.length
    const now = Date.now()
    if (now - last > 150) {
      last = now
      onProgress(received, total)
    }
  })
  await pipeline(body, createWriteStream(part, { flags: resumed ? 'a' : 'w' }), { signal })
  onProgress(received, total)
  await fs.rename(part, dest)
}

/** Unpack a .tar.bz2 with the system tar (bsdtar ships with macOS and Windows 10+). */
async function extractTarBz2(archive: string, cwd: string): Promise<void> {
  const tar =
    process.platform === 'win32'
      ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      : 'tar'
  await run(tar, ['-xjf', archive], { cwd, windowsHide: true })
}

export async function downloadModel(
  id: string,
  emit: (p: DownloadProgress) => void
): Promise<void> {
  if (active.has(id)) return
  const ctrl = new AbortController()
  active.set(id, ctrl)
  const progress = (received: number, total: number) =>
    emit({ id, received, total, done: false })
  try {
    const stt = STT_MODELS.find((m) => m.id === id)
    const llm = LLM_MODELS.find((m) => m.id === id)
    if (stt) {
      await fs.mkdir(paths.sttModels, { recursive: true })
      if (!existsSync(vadPath())) await fetchFile(VAD_URL, vadPath(), ctrl.signal, () => {})
      const archive = join(paths.sttModels, `${stt.dir}.tar.bz2`)
      await fetchFile(stt.url, archive, ctrl.signal, progress)
      await extractTarBz2(archive, paths.sttModels)
      await fs.rm(archive, { force: true })
      await fs.rm(join(sttModelDir(stt), 'test_wavs'), { recursive: true, force: true })
    } else if (llm) {
      await fs.mkdir(paths.llmModels, { recursive: true })
      await fetchFile(llm.url, join(paths.llmModels, llm.file), ctrl.signal, progress)
    } else {
      throw new Error(`Unknown model: ${id}`)
    }
    emit({ id, received: 1, total: 1, done: true })
  } catch (err) {
    const message = ctrl.signal.aborted ? 'Cancelled' : (err as Error).message
    emit({ id, received: 0, total: 0, done: true, error: message })
  } finally {
    active.delete(id)
  }
}

export function cancelDownload(id: string): void {
  active.get(id)?.abort()
}

export async function removeModel(id: string): Promise<void> {
  const stt = STT_MODELS.find((m) => m.id === id)
  const llm = LLM_MODELS.find((m) => m.id === id)
  if (stt) await fs.rm(sttModelDir(stt), { recursive: true, force: true })
  if (llm) {
    const p = join(paths.llmModels, llm.file)
    await fs.rm(p, { force: true })
    await fs.rm(`${p}.part`, { force: true })
  }
}
