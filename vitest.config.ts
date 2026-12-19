import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Agent worktrees under .claude/ hold copies of the tests; run only this checkout's.
    exclude: [...configDefaults.exclude, '.claude/**']
  }
})
