export interface Capture {
  sampleRate: number
  stop(): void
}

/**
 * Open the microphone and stream mono Float32 chunks (~100 ms each).
 * Asks for 16 kHz so no resampling is needed; if the browser refuses, the
 * worker resamples from whatever rate we get.
 */
export async function startCapture(
  deviceId: string,
  onChunk: (samples: Float32Array) => void,
  onLevel: (level: number) => void
): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId && deviceId !== 'default' ? { exact: deviceId } : undefined,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  })
  let ctx: AudioContext
  try {
    ctx = new AudioContext({ sampleRate: 16000 })
  } catch {
    ctx = new AudioContext()
  }
  try {
    await ctx.audioWorklet.addModule(new URL('recorder-worklet.js', document.baseURI).href)
    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'vote-recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      processorOptions: { chunk: Math.round(ctx.sampleRate / 10) }
    })
    let smooth = 0
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const samples = e.data
      let sum = 0
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
      const db = 20 * Math.log10(Math.sqrt(sum / samples.length) + 1e-9)
      const level = Math.min(1, Math.max(0, (db + 55) / 45))
      smooth = level > smooth ? level : smooth * 0.7 + level * 0.3
      onLevel(smooth)
      onChunk(samples)
    }
    source.connect(node)
    return {
      sampleRate: ctx.sampleRate,
      stop() {
        node.port.onmessage = null
        source.disconnect()
        stream.getTracks().forEach((t) => t.stop())
        void ctx.close()
      }
    }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
    throw err
  }
}

export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter((d) => d.kind === 'audioinput')
}
