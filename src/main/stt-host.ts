import { utilityProcess, type UtilityProcess } from 'electron'
import { join } from 'node:path'
import type { SttEvent } from '../shared/types'
import { STT_MODELS } from '../shared/catalog'
import { listModels, sttModelDir, vadPath } from './models'

/** Owns the speech-to-text utility process and relays its events. */
export class SttHost {
  private child: UtilityProcess | null = null
  private stopWaiters: Array<() => void> = []

  constructor(private emit: (e: SttEvent) => void) {}

  private ensureChild(): UtilityProcess {
    if (this.child) return this.child
    const child = utilityProcess.fork(join(__dirname, 'stt-worker.js'), [], {
      serviceName: 'Nota brevis Speech',
      stdio: 'inherit'
    })
    child.on('message', (m: SttEvent) => {
      if (m.type === 'stopped') {
        this.stopWaiters.splice(0).forEach((r) => r())
      }
      this.emit(m)
    })
    child.on('exit', (code) => {
      this.child = null
      this.stopWaiters.splice(0).forEach((r) => r())
      if (code !== 0) this.emit({ type: 'error', message: `Speech engine stopped (code ${code}).` })
    })
    this.child = child
    return child
  }

  start(modelId: string, sampleRate: number): void {
    const entry = STT_MODELS.find((m) => m.id === modelId)
    if (!entry) throw new Error(`Unknown speech model: ${modelId}`)
    const installed = listModels().find((m) => m.id === modelId)?.installed
    if (!installed) throw new Error(`${entry.name} is not downloaded yet. Open Settings to get it.`)
    this.ensureChild().postMessage({
      type: 'start',
      engine: entry.engine,
      modelDir: sttModelDir(entry),
      vadPath: vadPath(),
      sampleRate
    })
  }

  audio(samples: Float32Array): void {
    this.child?.postMessage({ type: 'audio', samples })
  }

  /** Resolves after the last phrase has been decoded and sent. */
  stop(): Promise<void> {
    if (!this.child) return Promise.resolve()
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 10_000)
      this.stopWaiters.push(() => {
        clearTimeout(timer)
        resolve()
      })
      this.child!.postMessage({ type: 'stop' })
    })
  }

  dispose(): void {
    this.child?.kill()
    this.child = null
  }
}
