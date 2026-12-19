/**
 * Speech-to-text worker, run as an Electron utility process so decoding never
 * blocks the UI.
 *
 * Moonshine, Parakeet and SenseVoice are offline (non-streaming) models, so live text is
 * produced the way sherpa-onnx's "simulated streaming" examples do it:
 *
 *   - Silero VAD watches the audio for speech.
 *   - While someone is speaking, the phrase so far is re-decoded every few
 *     hundred ms and sent as a "partial".
 *   - When the VAD sees the phrase end (a short pause, or a max length), the
 *     whole phrase is decoded once more and sent as a "final".
 */
import type { SttEngineConfig } from '../shared/catalog'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sherpa = require('sherpa-onnx-node')

type In =
  | { type: 'start'; engine: SttEngineConfig; modelDir: string; vadPath: string; sampleRate: number }
  | { type: 'audio'; samples: Float32Array }
  | { type: 'stop' }

type Out =
  | { type: 'ready' }
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'stopped' }
  | { type: 'error'; message: string }

const parentPort = (process as unknown as { parentPort: Electron.ParentPort }).parentPort
const send = (m: Out) => parentPort.postMessage(m)

const SR = 16000
const WINDOW = 512 // Silero VAD window at 16 kHz
const PREROLL = WINDOW * 10 // keep ~0.3 s before speech so first words aren't clipped
const MIN_PARTIAL_MS = 250

let recognizer: any = null
let recognizerKey = ''
let vad: any = null
let resampler: any = null

let buffer = new Float32Array(0)
let offset = 0
let speaking = false
let lastPartial = 0
let partialEvery = MIN_PARTIAL_MS
let running = false

function join(dir: string, file: string): string {
  return `${dir}/${file}`
}

function buildRecognizer(engine: SttEngineConfig, dir: string): any {
  const modelConfig: Record<string, unknown> = {
    tokens: join(dir, engine.tokens),
    numThreads: 2,
    provider: 'cpu',
    debug: 0
  }
  if (engine.type === 'moonshine2') {
    modelConfig.moonshine = {
      encoder: join(dir, engine.encoder),
      mergedDecoder: join(dir, engine.mergedDecoder)
    }
  } else if (engine.type === 'sense_voice') {
    // Language '' lets SenseVoice detect it; inverse text normalisation writes "3" rather than "three".
    modelConfig.senseVoice = { model: join(dir, engine.model), language: '', useInverseTextNormalization: 1 }
  } else {
    modelConfig.transducer = {
      encoder: join(dir, engine.encoder),
      decoder: join(dir, engine.decoder),
      joiner: join(dir, engine.joiner)
    }
    modelConfig.modelType = 'nemo_transducer'
  }
  return new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SR, featureDim: 80 },
    modelConfig,
    decodingMethod: 'greedy_search'
  })
}

function buildVad(vadPath: string): any {
  return new sherpa.Vad(
    {
      sileroVad: {
        model: vadPath,
        threshold: 0.5,
        minSpeechDuration: 0.25,
        minSilenceDuration: 0.5,
        maxSpeechDuration: 20,
        windowSize: WINDOW
      },
      sampleRate: SR,
      numThreads: 1,
      provider: 'cpu',
      debug: 0
    },
    60
  )
}

function decode(samples: Float32Array): string {
  const stream = recognizer.createStream()
  stream.acceptWaveform({ samples, sampleRate: SR })
  recognizer.decode(stream)
  return cleanText(recognizer.getResult(stream).text ?? '')
}

/** Drop empty results and the bracketed noise tags some models emit. */
function cleanText(text: string): string {
  return text
    .replace(/\[(?:[a-z _]+)\]|<\|[^|]*\|>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function append(samples: Float32Array): void {
  const next = new Float32Array(buffer.length + samples.length)
  next.set(buffer)
  next.set(samples, buffer.length)
  buffer = next
}

function resetPhrase(): void {
  buffer = new Float32Array(0)
  offset = 0
  speaking = false
}

function finishPhrases(): void {
  while (!vad.isEmpty()) {
    vad.pop()
    const text = decode(buffer)
    if (text) send({ type: 'final', text })
    resetPhrase()
  }
}

function onAudio(input: Float32Array): void {
  if (!running) return
  const samples = resampler ? resampler.resample(input) : input
  append(samples)

  while (offset + WINDOW <= buffer.length) {
    vad.acceptWaveform(buffer.subarray(offset, offset + WINDOW))
    if (!speaking && vad.isDetected()) {
      speaking = true
      lastPartial = 0
    }
    offset += WINDOW
  }

  if (!speaking && buffer.length > PREROLL) {
    const drop = buffer.length - PREROLL
    buffer = buffer.slice(drop)
    offset -= drop
  }

  if (speaking && vad.isEmpty() && Date.now() - lastPartial > partialEvery) {
    const t0 = Date.now()
    const text = decode(buffer)
    // Slow machines or long phrases: back off so decoding never falls behind.
    partialEvery = Math.max(MIN_PARTIAL_MS, (Date.now() - t0) * 2)
    lastPartial = Date.now()
    if (text) send({ type: 'partial', text })
  }

  finishPhrases()
}

function start(m: Extract<In, { type: 'start' }>): void {
  const key = `${m.modelDir}|${m.engine.type}`
  if (recognizer === null || recognizerKey !== key) {
    recognizer = buildRecognizer(m.engine, m.modelDir)
    recognizerKey = key
  }
  if (vad === null) vad = buildVad(m.vadPath)
  vad.reset()
  resampler = m.sampleRate !== SR ? new sherpa.LinearResampler(m.sampleRate, SR) : null
  resetPhrase()
  partialEvery = MIN_PARTIAL_MS
  running = true
  send({ type: 'ready' })
}

function stop(): void {
  if (running && vad) {
    vad.flush()
    if (!vad.isEmpty()) {
      finishPhrases()
    } else if (speaking && buffer.length > 0) {
      const text = decode(buffer)
      if (text) send({ type: 'final', text })
    }
    vad.reset()
  }
  running = false
  resetPhrase()
  send({ type: 'stopped' })
}

parentPort.on('message', (e: { data: In }) => {
  const m = e.data
  try {
    if (m.type === 'start') start(m)
    else if (m.type === 'audio') onAudio(m.samples)
    else if (m.type === 'stop') stop()
  } catch (err) {
    running = false
    send({ type: 'error', message: (err as Error).message })
  }
})
