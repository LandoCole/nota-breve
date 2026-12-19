import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { Skill } from '../shared/types'

/**
 * A skill is a markdown file with a small front matter block:
 *
 *   ---
 *   name: Clean up
 *   description: Fix grammar and give the note structure.
 *   ---
 *   Instructions for the model, in plain language.
 *
 * Built-in skills ship with the app. User skills live in the app's data
 * folder; a user skill with the same id as a built-in one replaces it.
 */

export function parseSkill(id: string, source: string, builtIn: boolean): Skill {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  const head: Record<string, string> = {}
  let body = source
  if (m) {
    body = m[2]
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^(\w+)\s*:\s*(.*)$/)
      if (kv) head[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '')
    }
  }
  return {
    id,
    name: head.name || id,
    description: head.description || '',
    instructions: body.trim(),
    builtIn
  }
}

export function serializeSkill(s: Pick<Skill, 'name' | 'description' | 'instructions'>): string {
  const oneLine = (v: string) => v.replace(/\s+/g, ' ').trim()
  return `---\nname: ${oneLine(s.name)}\ndescription: ${oneLine(s.description)}\n---\n${s.instructions.trim()}\n`
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'skill'
  )
}

async function readDir(dir: string, builtIn: boolean): Promise<Skill[]> {
  let names: string[] = []
  try {
    names = await fs.readdir(dir)
  } catch {
    return []
  }
  const skills = await Promise.all(
    names
      .filter((n) => n.endsWith('.md'))
      .map(async (n) => parseSkill(n.slice(0, -3), await fs.readFile(join(dir, n), 'utf8'), builtIn))
  )
  return skills
}

export class SkillsStore {
  constructor(
    private builtInDir: string,
    private userDir: string
  ) {}

  async list(): Promise<Skill[]> {
    const builtIn = await readDir(this.builtInDir, true)
    const user = await readDir(this.userDir, false)
    const byId = new Map<string, Skill>()
    for (const s of builtIn) byId.set(s.id, s)
    for (const s of user) byId.set(s.id, byId.has(s.id) ? { ...s, edited: true } : s)
    const order = (s: Skill) => (s.id === 'clean-up' ? 0 : s.builtIn ? 1 : 2)
    return [...byId.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name))
  }

  async get(id: string): Promise<Skill | undefined> {
    return (await this.list()).find((s) => s.id === id)
  }

  async save(input: { id?: string; name: string; description: string; instructions: string }): Promise<Skill> {
    if (!input.name.trim()) throw new Error('A skill needs a name.')
    if (!input.instructions.trim()) throw new Error('A skill needs instructions.')
    await fs.mkdir(this.userDir, { recursive: true })
    const id = input.id && /^[a-z0-9-]+$/.test(input.id) ? input.id : slugify(input.name)
    await fs.writeFile(join(this.userDir, `${id}.md`), serializeSkill(input), 'utf8')
    return parseSkill(id, serializeSkill(input), false)
  }

  /** Removes a user skill. For an edited built-in, this restores the original. */
  async remove(id: string): Promise<void> {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Not a skill id: ${id}`)
    await fs.rm(join(this.userDir, `${id}.md`), { force: true })
  }
}
