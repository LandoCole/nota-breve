import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SkillsStore, parseSkill, serializeSkill, slugify } from '../src/main/skills'
import { chunkText, cleanOutput } from '../src/main/skill-prompt'

describe('skills', () => {
  it('round-trips front matter', () => {
    const s = parseSkill('x', serializeSkill({ name: 'My skill', description: 'Does it', instructions: 'Do it.' }), false)
    expect(s).toMatchObject({ id: 'x', name: 'My skill', description: 'Does it', instructions: 'Do it.' })
  })
  it('slugifies names', () => {
    expect(slugify('Meeting Notes!')).toBe('meeting-notes')
  })
  it('loads built-ins, lets user skills override them, and restores on remove', async () => {
    const store = new SkillsStore(join(__dirname, '../skills'), mkdtempSync(join(tmpdir(), 'vote-skills-')))
    const builtIn = await store.list()
    expect(builtIn[0].id).toBe('clean-up')
    expect(builtIn.every((s) => s.builtIn)).toBe(true)
    await store.save({ id: 'clean-up', name: 'Clean up', description: 'mine', instructions: 'custom' })
    expect((await store.get('clean-up'))?.instructions).toBe('custom')
    await store.remove('clean-up')
    expect((await store.get('clean-up'))?.builtIn).toBe(true)
  })
})

describe('skill prompt helpers', () => {
  it('chunks long text on paragraph boundaries', () => {
    const para = 'word '.repeat(300).trim()
    const chunks = chunkText([para, para, para].join('\n\n'), 3500)
    expect(chunks.length).toBe(2)
    expect(chunks.every((c) => c.length <= 3500)).toBe(true)
  })
  it('strips fences and prefaces', () => {
    expect(cleanOutput('```markdown\n# Hi\n```')).toBe('# Hi')
    expect(cleanOutput("Here's the cleaned note:\n\n# Hi")).toBe('# Hi')
    expect(cleanOutput('<think>x</think>\n# Hi')).toBe('# Hi')
  })
})
