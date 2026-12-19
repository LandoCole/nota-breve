import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { VoteApi } from '../shared/types'

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const invoke = ipcRenderer.invoke.bind(ipcRenderer)

const api: VoteApi = {
  platform: process.platform,
  copyText: (text) => invoke('clipboard:writeText', text),
  settings: {
    get: () => invoke('settings:get'),
    set: (patch) => invoke('settings:set', patch),
    chooseNotesDir: () => invoke('settings:chooseNotesDir'),
    chooseCustomModel: () => invoke('settings:chooseCustomModel')
  },
  notes: {
    list: () => invoke('notes:list'),
    read: (id) => invoke('notes:read', id),
    create: (format, folder) => invoke('notes:create', format, folder),
    save: (id, body) => invoke('notes:save', id, body),
    rename: (id, title) => invoke('notes:rename', id, title),
    setFormat: (id, format) => invoke('notes:setFormat', id, format),
    remove: (id) => invoke('notes:remove', id),
    reveal: (id) => invoke('notes:reveal', id),
    move: (id, folder) => invoke('notes:move', id, folder),
    folders: () => invoke('notes:folders'),
    createFolder: (name, parent) => invoke('notes:createFolder', name, parent),
    renameFolder: (folder, name) => invoke('notes:renameFolder', folder, name),
    removeFolder: (folder) => invoke('notes:removeFolder', folder),
    vaporize: (folder) => invoke('notes:vaporize', folder),
    onChanged: (cb) => on('notes:changed', cb)
  },
  models: {
    list: () => invoke('models:list'),
    download: (id) => invoke('models:download', id),
    cancel: (id) => invoke('models:cancel', id),
    remove: (id) => invoke('models:remove', id),
    onProgress: (cb) => on('models:progress', cb)
  },
  skills: {
    list: () => invoke('skills:list'),
    save: (skill) => invoke('skills:save', skill),
    remove: (id) => invoke('skills:remove', id),
    openFolder: () => invoke('skills:openFolder')
  },
  stt: {
    start: (sampleRate) => invoke('stt:start', sampleRate),
    audio: (samples) => ipcRenderer.send('stt:audio', samples),
    stop: () => invoke('stt:stop'),
    onEvent: (cb) => on('stt:event', cb)
  },
  llm: {
    run: (runId, skillId, text) => invoke('llm:run', runId, skillId, text),
    cancel: (runId) => invoke('llm:cancel', runId),
    onEvent: (cb) => on('llm:event', cb)
  }
}

contextBridge.exposeInMainWorld('vote', api)
