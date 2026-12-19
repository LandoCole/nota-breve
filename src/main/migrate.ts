import { app } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface MigrationPaths {
  oldData: string
  newData: string
  oldNotes: string
  newNotes: string
}

/** What the app itself keeps in its data folder (the rest is Chromium's cache). */
const APP_FILES = ['settings.json', 'skills', 'models']

/**
 * Move the app's files (settings, skills, downloaded models) from the old data
 * folder to the new one, and the notes folder too if the notes are still in the
 * old default place. Electron creates the new data folder for its own caches
 * before any app code runs, so "already migrated" means it has the app's files.
 */
export function migrateFolders(p: MigrationPaths): { data: boolean; notes: boolean } {
  const none = { data: false, notes: false }
  if (p.oldData === p.newData || !existsSync(p.oldData)) return none
  if (APP_FILES.some((f) => existsSync(join(p.newData, f)))) return none
  const moving = APP_FILES.filter((f) => existsSync(join(p.oldData, f)))
  if (moving.length === 0) return none
  mkdirSync(p.newData, { recursive: true })
  for (const f of moving) renameSync(join(p.oldData, f), join(p.newData, f))

  const settingsFile = join(p.newData, 'settings.json')
  let settings: { notesDir?: string } = {}
  try {
    settings = JSON.parse(readFileSync(settingsFile, 'utf8'))
  } catch {
    // No settings saved yet: the notes are in the old default folder, if anywhere.
  }
  const usesOldDefault = !settings.notesDir || settings.notesDir === p.oldNotes
  if (!usesOldDefault || !existsSync(p.oldNotes)) return { data: true, notes: false }
  // An empty new notes folder (made by a launch before this ran) can give way.
  if (existsSync(p.newNotes)) {
    if (readdirSync(p.newNotes).length > 0) return { data: true, notes: false }
    rmdirSync(p.newNotes)
  }
  renameSync(p.oldNotes, p.newNotes)
  writeFileSync(settingsFile, JSON.stringify({ ...settings, notesDir: p.newNotes }, null, 2))
  return { data: true, notes: true }
}

/** Earlier names of the app, most recent first. */
const OLD_NAMES = ['Nota breva', 'Nota brevis', 'Vote']

/**
 * The app used to be called "Nota breva", "Nota brevis" and "Vote". Moves the
 * data from the most recent old name that has any; once the new folder has the
 * app's files, the rest are skipped. Runs before anything reads settings; on
 * failure it logs and carries on, and the app starts fresh.
 */
export function migrateFromOldNames(): void {
  for (const oldName of OLD_NAMES) {
    try {
      const moved = migrateFolders({
        oldData: join(app.getPath('appData'), oldName),
        newData: app.getPath('userData'),
        oldNotes: join(app.getPath('documents'), oldName),
        newNotes: join(app.getPath('documents'), app.getName())
      })
      if (moved.data) return
    } catch (err) {
      console.error(`Could not move data from the old ${oldName} folders:`, err)
    }
  }
}
