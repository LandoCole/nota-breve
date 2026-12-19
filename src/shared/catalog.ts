/**
 * Models Nota brevis knows how to download and run.
 *
 * Speech models come from the sherpa-onnx release page (ONNX, int8) and are
 * shipped as .tar.bz2 archives. LLMs are single GGUF files from Hugging Face.
 */

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models'

export type SttEngineConfig =
  | { type: 'moonshine2'; encoder: string; mergedDecoder: string; tokens: string }
  | { type: 'nemo_transducer'; encoder: string; decoder: string; joiner: string; tokens: string }

export interface SttCatalogEntry {
  id: string
  name: string
  detail: string
  sizeMB: number
  url: string
  /** Folder the archive extracts to. */
  dir: string
  engine: SttEngineConfig
}

export interface LlmCatalogEntry {
  id: string
  name: string
  detail: string
  sizeMB: number
  url: string
  file: string
}

export const VAD_URL = `${SHERPA}/silero_vad.onnx`
export const VAD_FILE = 'silero_vad.onnx'

export const STT_MODELS: SttCatalogEntry[] = [
  {
    id: 'moonshine-v2-tiny-en',
    name: 'Moonshine v2 Tiny',
    detail: 'English. Fastest, good for most voices.',
    sizeMB: 29,
    url: `${SHERPA}/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2`,
    dir: 'sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27',
    engine: {
      type: 'moonshine2',
      encoder: 'encoder_model.ort',
      mergedDecoder: 'decoder_model_merged.ort',
      tokens: 'tokens.txt'
    }
  },
  {
    id: 'moonshine-v2-base-en',
    name: 'Moonshine v2 Base',
    detail: 'English. More accurate, a little slower.',
    sizeMB: 111,
    url: `${SHERPA}/sherpa-onnx-moonshine-base-en-quantized-2026-02-27.tar.bz2`,
    dir: 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27',
    engine: {
      type: 'moonshine2',
      encoder: 'encoder_model.ort',
      mergedDecoder: 'decoder_model_merged.ort',
      tokens: 'tokens.txt'
    }
  },
  {
    id: 'parakeet-tdt-110m-en',
    name: 'Parakeet TDT 110M',
    detail: 'English. Punctuation and capitals built in.',
    sizeMB: 108,
    url: `${SHERPA}/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2`,
    dir: 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8',
    engine: {
      type: 'nemo_transducer',
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.int8.onnx',
      joiner: 'joiner.int8.onnx',
      tokens: 'tokens.txt'
    }
  },
  {
    id: 'parakeet-tdt-0.6b-v3',
    name: 'Parakeet TDT 0.6B v3',
    detail: '25 European languages. Most accurate, largest.',
    sizeMB: 488,
    url: `${SHERPA}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
    dir: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
    engine: {
      type: 'nemo_transducer',
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.int8.onnx',
      joiner: 'joiner.int8.onnx',
      tokens: 'tokens.txt'
    }
  }
]

const HF = 'https://huggingface.co'

export const LLM_MODELS: LlmCatalogEntry[] = [
  {
    id: 'lfm2.5-1.2b',
    name: 'LFM2.5 1.2B Instruct',
    detail: 'Liquid AI. Best formatting quality.',
    sizeMB: 730,
    url: `${HF}/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/resolve/main/LFM2.5-1.2B-Instruct-Q4_K_M.gguf`,
    file: 'LFM2.5-1.2B-Instruct-Q4_K_M.gguf'
  },
  {
    id: 'qwen3.5-0.8b',
    name: 'Qwen3.5 0.8B',
    detail: 'Alibaba Qwen. Smallest and quickest.',
    sizeMB: 532,
    url: `${HF}/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf`,
    file: 'Qwen3.5-0.8B-Q4_K_M.gguf'
  },
  {
    id: 'llama3.2-1b',
    name: 'Llama 3.2 1B Instruct',
    detail: 'Meta Llama. A solid all-rounder.',
    sizeMB: 807,
    url: `${HF}/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf`,
    file: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf'
  }
]

export const DEFAULT_STT = 'moonshine-v2-tiny-en'
export const DEFAULT_LLM = 'lfm2.5-1.2b'
