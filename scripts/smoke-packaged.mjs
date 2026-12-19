// Checks that a packaged build can load its native modules. Run it with the
// packaged app's own executable in Node mode, so the modules load from the asar
// archive and its unpacked folder exactly as they do at run time:
//
//   ELECTRON_RUN_AS_NODE=1 <Nota brevis executable> scripts/smoke-packaged.mjs <resources dir>
//
// The resources dir is Nota brevis.app/Contents/Resources on macOS and
// <unpacked dir>/resources on Windows.
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const resources = process.argv[2] && resolve(process.argv[2])
if (!resources) throw new Error('usage: smoke-packaged.mjs <resources dir>')
const modules = join(resources, 'app.asar', 'node_modules')
console.log(`Electron ${process.versions.electron}, ${process.platform}-${process.arch}`)

// sherpa-onnx-node: throws if it cannot find or load the addon for this platform.
const sherpa = createRequire(join(modules, 'noop.js'))('sherpa-onnx-node')
for (const name of ['Vad', 'OfflineRecognizer']) {
  if (typeof sherpa[name] !== 'function') throw new Error(`sherpa-onnx-node has no ${name}`)
}
console.log('sherpa-onnx-node: loaded')

// node-llama-cpp: load a prebuilt llama.cpp binding, never compile one.
const llamaEntry = pathToFileURL(join(modules, 'node-llama-cpp', 'dist', 'index.js')).href
const { getLlama } = await import(llamaEntry)
const llama = await getLlama({ build: 'never', progressLogs: false })
console.log(`node-llama-cpp: loaded (gpu: ${llama.gpu}, build: ${llama.buildType})`)
await llama.dispose()
