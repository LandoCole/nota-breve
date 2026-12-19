import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Settings } from '../shared/types'
import { DEFAULT_LLM, DEFAULT_STT } from '../shared/catalog'
import { paths } from './paths'

let cache: Settings | null = null

function defaults(): Settings {
  return {
    notesDir: paths.defaultNotesDir,
    defaultFormat: 'md',
    theme: 'system',
    sttModel: DEFAULT_STT,
    llmModel: DEFAULT_LLM,
    customLlmPath: '',
    micDeviceId: 'default',
    sidebarOpen: true,
    folder: null,
    defaultSkill: 'clean-up'
  }
}

export function getSettings(): Settings {
  if (cache) return cache
  let stored: Partial<Settings> = {}
  try {
    stored = JSON.parse(readFileSync(paths.settingsFile, 'utf8'))
  } catch {
    // First run or unreadable file: fall back to defaults.
  }
  cache = { ...defaults(), ...stored }
  return cache
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch }
  mkdirSync(dirname(paths.settingsFile), { recursive: true })
  writeFileSync(paths.settingsFile, JSON.stringify(next, null, 2))
  cache = next
  return next
}
