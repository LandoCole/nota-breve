import type { Llama, LlamaModel } from 'node-llama-cpp'
import type { Skill } from '../shared/types'
import { chunkText, cleanOutput, systemPrompt, userPrompt } from './skill-prompt'

/**
 * Runs skills with a local GGUF model through node-llama-cpp (llama.cpp with
 * Metal on Apple Silicon, and CUDA/Vulkan/CPU on Windows).
 *
 * The model stays loaded between runs; switching models unloads the old one.
 */
export class LlmEngine {
  private llama: Llama | null = null
  private model: LlamaModel | null = null
  private modelPath = ''
  private runs = new Map<string, AbortController>()

  private async load(modelPath: string, onStatus: (m: string) => void): Promise<LlamaModel> {
    if (this.model && this.modelPath === modelPath) return this.model
    // node-llama-cpp is ESM-only; a dynamic import works from the CJS main bundle.
    const { getLlama } = await import('node-llama-cpp')
    onStatus('Loading model')
    this.llama ??= await getLlama()
    await this.model?.dispose()
    this.model = null
    this.model = await this.llama.loadModel({ modelPath })
    this.modelPath = modelPath
    return this.model
  }

  async run(
    runId: string,
    modelPath: string,
    skill: Skill,
    text: string,
    onToken: (t: string) => void,
    onStatus: (m: string) => void
  ): Promise<string> {
    const ctrl = new AbortController()
    this.runs.set(runId, ctrl)
    const { LlamaChatSession } = await import('node-llama-cpp')
    try {
      const model = await this.load(modelPath, onStatus)
      const chunks = chunkText(text)
      if (chunks.length === 0) return ''
      const context = await model.createContext({ contextSize: { max: 8192 } })
      try {
        const session = new LlamaChatSession({
          contextSequence: context.getSequence(),
          systemPrompt: systemPrompt()
        })
        const outputs: string[] = []
        for (let i = 0; i < chunks.length; i++) {
          if (chunks.length > 1) onStatus(`Part ${i + 1} of ${chunks.length}`)
          else onStatus('Writing')
          if (i > 0) onToken('\n\n')
          const out = await session.prompt(userPrompt(skill, chunks[i], { index: i, count: chunks.length }), {
            temperature: 0.2,
            topP: 0.9,
            repeatPenalty: { penalty: 1.05 },
            maxTokens: Math.min(4096, Math.ceil(chunks[i].length / 2) + 512),
            budgets: { thoughtTokens: 0 },
            signal: ctrl.signal,
            stopOnAbortSignal: true,
            onTextChunk: onToken
          })
          outputs.push(cleanOutput(out))
          session.resetChatHistory()
        }
        return outputs.join('\n\n').trim()
      } finally {
        await context.dispose()
      }
    } finally {
      this.runs.delete(runId)
    }
  }

  cancel(runId: string): void {
    this.runs.get(runId)?.abort()
  }

  async dispose(): Promise<void> {
    for (const c of this.runs.values()) c.abort()
    await this.model?.dispose()
    await this.llama?.dispose()
  }
}
