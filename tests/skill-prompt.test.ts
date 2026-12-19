import { describe, expect, it } from 'vitest'
import { chunkText, cleanOutput, userPrompt } from '../src/main/skill-prompt'

describe('cleanOutput', () => {
  it('drops reasoning before an unpaired </think>', () => {
    expect(cleanOutput('draft\n</think>\n\n# Note\n- [ ] Task')).toBe('# Note\n- [ ] Task')
  })
  it('strips fences, prefaces and trailing spaces', () => {
    expect(cleanOutput("Here's your note:\n```markdown\n# A  \nb  \n```")).toBe('# A\nb')
  })
  it('collapses doubled checkboxes', () => {
    expect(cleanOutput('- [ ] [ ] Email users')).toBe('- [ ] Email users')
  })
})

describe('userPrompt', () => {
  const skill = { id: 's', name: 'S', description: '', instructions: 'Do X.', builtIn: true }
  it('puts instructions after the transcript', () => {
    const p = userPrompt(skill, 'hello')
    expect(p.indexOf('</transcript>')).toBeLessThan(p.indexOf('Do X.'))
  })
  it('tells later parts not to add a title', () => {
    expect(userPrompt(skill, 'x', { index: 1, count: 2 })).toContain('Do not add a "# " title')
    expect(userPrompt(skill, 'x', { index: 0, count: 2 })).not.toContain('Do not add')
  })
})

describe('chunkText', () => {
  it('keeps short text whole and splits long text on paragraphs', () => {
    expect(chunkText('a b')).toEqual(['a b'])
    const long = Array.from({ length: 4 }, (_, i) => `${i}`.repeat(30)).join('\n\n')
    expect(chunkText(long, 70).length).toBe(2)
  })
})
