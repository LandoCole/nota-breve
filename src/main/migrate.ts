import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface MigrationPaths {
  oldData: string
  newData: string
  oldNotes: string
  newNotes: string
}

/**
 * Move the old data folder (settings, skills, downloaded models) to the new
 * one, and the notes folder too if the notes are still in the old default
 * place. Does nothing once the new data folder exists. Returns what moved.
 */
export function migrateFolders(p: MigrationPaths): { data: boolean; notes: boolean } {
  if (p.oldData === p.newData || existsSync(p.newData) || !existsSync(p.oldData)) return { data: false, notes: false }
  renameSync(p.oldData, p.newData)

  const settingsFile = join(p.newData, 'settings.json')
  let settings: { notesDir?: string } = {}
  try {
    settings = JSON.parse(readFileSync(settingsFile, 'utf8'))
  } catch {
    // No settings saved yet: the notes are in the old default folder, if anywhere.
  }
  const usesOldDefault = !settings.notesDir || settings.notesDir === p.oldNotes
  if (!usesOldDefault || !existsSync(p.oldNotes) || existsSync(p.newNotes)) return { data: true, notes: false }
  renameSync(p.oldNotes, p.newNotes)
  writeFileSync(settingsFile, JSON.stringify({ ...settings, notesDir: p.newNotes }, null, 2))
  return { data: true, notes: true }
}

/**
 * The app used to be called "Vote". Runs before anything reads settings; on
 * failure it logs and carries on, and the app starts fresh.
 */
export function migrateFromVote(): void {
  try {
    migrateFolders({
      oldData: join(app.getPath('appData'), 'Vote'),
      newData: app.getPath('userData'),
      oldNotes: join(app.getPath('documents'), 'Vote'),
      newNotes: join(app.getPath('documents'), app.getName())
    })
  } catch (err) {
    console.error('Could not move data from the old Vote folders:', err)
  }
}
