// In development, macOS shows the running bundle's name in the menu bar and
// the Dock. `npm run dev` runs Electron's own Electron.app, so it would say
// "Electron". This renames that dev copy to the product name and re-signs it
// (ad hoc), so the menu bar reads "Nota brevis". Built apps are named by
// electron-builder and don't need this. Runs after npm install; safe to rerun.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'darwin') process.exit(0)

const root = join(import.meta.dirname, '..')
const app = join(root, 'node_modules/electron/dist/Electron.app')
const plist = join(app, 'Contents/Info.plist')
if (!existsSync(plist)) process.exit(0)

const name = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).productName
const read = (key) => execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist]).toString().trim()

try {
  if (read('CFBundleName') === name && read('CFBundleDisplayName') === name) process.exit(0)
  for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
    execFileSync('/usr/libexec/PlistBuddy', ['-c', `Set :${key} ${name}`, plist])
  }
  // Editing Info.plist breaks the outer bundle's signature, so sign it again.
  // Only the outer bundle: the helper apps inside keep their own signatures.
  // Clear extended attributes first; codesign refuses files that have them.
  execFileSync('xattr', ['-cr', app])
  execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  console.log(`dev-app-name: the dev Electron.app is now called "${name}"`)
} catch (e) {
  console.warn(`dev-app-name: could not rename the dev Electron.app (${e.message})`)
}
