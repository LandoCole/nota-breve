/**
 * Models Nota breve knows how to download and run.
 *
 * Speech models come from the sherpa-onnx release page (ONNX, int8) and are
 * shipped as .tar.bz2 archives. LLMs are single GGUF files from Hugging Face.
 */

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models'

export type SttEngineConfig =
  | { type: 'moonshine2'; encoder: string; mergedDecoder: string; tokens: string }
  | { type: 'nemo_transducer'; encoder: string; decoder: string; joiner: string; tokens: string }
  | { type: 'sense_voice'; model: string; tokens: string }

export interface SttCatalogEntry {
  id: string
  name: string
  detail: string
  sizeMB: number
  url: string
  /** Folder the archive extracts to. */
  dir: string
  engine: SttEngineConfig
  /**
   * Speed and accuracy, 1–5 (higher is better), relative to the other models here.
   * Measured December 2026 on 100 LibriSpeech test-other clips (12 minutes of
   * English) as the app runs them: int8, CPU, 2 threads, on an Apple M1.
   *
   *   model                 words wrong   speed (× real time)
   *   Moonshine v2 Tiny        13.8%            74×
   *   Parakeet TDT 110M         6.2%            70×
   *   Moonshine v2 Base         9.4%            47×
   *   SenseVoice Small          8.8%            41×
   *   Parakeet TDT 0.6B v3      4.6%            22×
   *   Parakeet TDT 0.6B v2      3.7%            20×
   *
   * Speed: 5 is 60× or more, 4 is 40×, 3 is 25×, 2 is 15×, 1 is slower.
   * Accuracy: 5 is under 4% of words wrong, 4 under 5%, 3 under 7%, 2 under 10%, 1 is more.
   */
  speed: number
  accuracy: number
  /** Short name for the languages it understands, and the full list. */
  languages: string
  languageList: string[]
}

const ENGLISH = ['English']
const EUROPEAN_25 = [
  'Bulgarian', 'Croatian', 'Czech', 'Danish', 'Dutch', 'English', 'Estonian', 'Finnish', 'French',
  'German', 'Greek', 'Hungarian', 'Italian', 'Latvian', 'Lithuanian', 'Maltese', 'Polish', 'Portuguese',
  'Romanian', 'Russian', 'Slovak', 'Slovenian', 'Spanish', 'Swedish', 'Ukrainian'
]
const EAST_ASIAN = ['Chinese', 'Cantonese', 'Japanese', 'Korean', 'English']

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
  // In the order the app lists them: fastest first, most accurate last.
  {
    id: 'moonshine-v2-tiny-en',
    name: 'Moonshine v2 Tiny',
    detail: 'English. Fastest and smallest.',
    sizeMB: 29,
    url: `${SHERPA}/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2`,
    dir: 'sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27',
    engine: {
      type: 'moonshine2',
      encoder: 'encoder_model.ort',
      mergedDecoder: 'decoder_model_merged.ort',
      tokens: 'tokens.txt'
    },
    speed: 5,
    accuracy: 1,
    languages: 'English',
    languageList: ENGLISH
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
    },
    speed: 5,
    accuracy: 3,
    languages: 'English',
    languageList: ENGLISH
  },
  {
    id: 'moonshine-v2-base-en',
    name: 'Moonshine v2 Base',
    detail: 'English.',
    sizeMB: 111,
    url: `${SHERPA}/sherpa-onnx-moonshine-base-en-quantized-2026-02-27.tar.bz2`,
    dir: 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27',
    engine: {
      type: 'moonshine2',
      encoder: 'encoder_model.ort',
      mergedDecoder: 'decoder_model_merged.ort',
      tokens: 'tokens.txt'
    },
    speed: 4,
    accuracy: 2,
    languages: 'English',
    languageList: ENGLISH
  },
  {
    id: 'sense-voice-small',
    name: 'SenseVoice Small',
    detail: 'Chinese, Cantonese, Japanese, Korean and English.',
    sizeMB: 155,
    url: `${SHERPA}/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2`,
    dir: 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17',
    engine: {
      type: 'sense_voice',
      model: 'model.int8.onnx',
      tokens: 'tokens.txt'
    },
    speed: 4,
    accuracy: 2,
    languages: 'Chinese, Japanese, Korean, English',
    languageList: EAST_ASIAN
  },
  {
    id: 'parakeet-tdt-0.6b-v3',
    name: 'Parakeet TDT 0.6B v3',
    detail: '25 European languages.',
    sizeMB: 488,
    url: `${SHERPA}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
    dir: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
    engine: {
      type: 'nemo_transducer',
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.int8.onnx',
      joiner: 'joiner.int8.onnx',
      tokens: 'tokens.txt'
    },
    speed: 2,
    accuracy: 4,
    languages: '25 European languages',
    languageList: EUROPEAN_25
  },
  {
    id: 'parakeet-tdt-0.6b-v2',
    name: 'Parakeet TDT 0.6B v2',
    detail: 'English. Most accurate.',
    sizeMB: 460,
    url: `${SHERPA}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2`,
    dir: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8',
    engine: {
      type: 'nemo_transducer',
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.int8.onnx',
      joiner: 'joiner.int8.onnx',
      tokens: 'tokens.txt'
    },
    speed: 2,
    accuracy: 5,
    languages: 'English',
    languageList: ENGLISH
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

export const DEFAULT_STT = 'parakeet-tdt-110m-en'
export const DEFAULT_LLM = 'lfm2.5-1.2b'
