import { app } from 'electron'
import { join } from 'node:path'

export const paths = {
  get userData() {
    return app.getPath('userData')
  },
  get settingsFile() {
    return join(app.getPath('userData'), 'settings.json')
  },
  get models() {
    return join(app.getPath('userData'), 'models')
  },
  get sttModels() {
    return join(app.getPath('userData'), 'models', 'stt')
  },
  get llmModels() {
    return join(app.getPath('userData'), 'models', 'llm')
  },
  get userSkills() {
    return join(app.getPath('userData'), 'skills')
  },
  /** Skills that ship with the app (read-only). */
  get builtInSkills() {
    return app.isPackaged
      ? join(process.resourcesPath, 'skills')
      : join(app.getAppPath(), 'skills')
  },
  get defaultNotesDir() {
    return join(app.getPath('documents'), 'Nota brevis')
  }
}
