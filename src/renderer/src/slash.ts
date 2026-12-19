/**
 * The "/" menu for Markdown notes: commands, matching, and the text edits
 * they make. Edits go through document.execCommand('insertText') so the
 * textarea's own undo (⌘Z / Ctrl+Z) still works afterwards.
 */

export interface SlashCommand {
  id: string
  label: string
  hint: string
  /** The Markdown it produces, shown in the menu so people learn the syntax. */
  glyph: string
  keys: string[]
  run(ta: HTMLTextAreaElement): void
}

/** Block prefixes a line can start with; switching block type replaces any of these. */
const BLOCK = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s+)?/

function replaceRange(ta: HTMLTextAreaElement, start: number, end: number, text: string, caret?: [number, number]) {
  ta.focus()
  ta.setSelectionRange(start, end)
  // insertText keeps the native undo stack and fires an input event for React.
  if (!document.execCommand('insertText', false, text)) {
    ta.setRangeText(text, start, end, 'end')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (caret) ta.setSelectionRange(start + caret[0], start + caret[1])
}

function lineBounds(value: string, pos: number): [number, number] {
  const start = value.lastIndexOf('\n', pos - 1) + 1
  const nl = value.indexOf('\n', pos)
  return [start, nl === -1 ? value.length : nl]
}

/** Set the current line's block type: "# ", "- ", "- [ ] ", "> ", or none. */
function setBlock(prefix: string) {
  return (ta: HTMLTextAreaElement) => {
    const [start, end] = lineBounds(ta.value, ta.selectionStart)
    const line = ta.value.slice(start, end)
    const m = line.match(BLOCK)!
    const indent = m[1] ?? ''
    // trimEnd: "/heading" typed after a space leaves that space behind.
    const content = line.slice(m[0].length).trimEnd()
    const next = `${indent}${prefix}${content}`
    replaceRange(ta, start, end, next, [next.length, next.length])
  }
}

/** Insert text at the caret; `select` picks a placeholder inside it to type over. */
function insert(text: string, select?: [number, number], ownLine = false) {
  return (ta: HTMLTextAreaElement) => {
    let pos = ta.selectionStart
    let t = text
    if (ownLine) {
      const [start, end] = lineBounds(ta.value, pos)
      const lineEmpty = ta.value.slice(start, end).trim() === ''
      if (lineEmpty) {
        // Use the empty line itself.
        replaceRange(ta, start, end, t, select ?? [t.length, t.length])
        return
      }
      pos = end
      ta.setSelectionRange(pos, pos)
      t = `\n${t}`
      if (select) select = [select[0] + 1, select[1] + 1]
    }
    replaceRange(ta, pos, pos, t, select ?? [t.length, t.length])
  }
}

function today(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

function now(): string {
  return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: 'text', label: 'Text', hint: 'Plain paragraph', glyph: '¶', keys: ['paragraph', 'plain', 'normal'], run: setBlock('') },
  { id: 'h1', label: 'Heading 1', hint: 'Note or section title', glyph: '#', keys: ['h1', 'title', 'heading'], run: setBlock('# ') },
  { id: 'h2', label: 'Heading 2', hint: 'Section heading', glyph: '##', keys: ['h2', 'heading', 'section'], run: setBlock('## ') },
  { id: 'h3', label: 'Heading 3', hint: 'Small heading', glyph: '###', keys: ['h3', 'heading', 'subheading'], run: setBlock('### ') },
  { id: 'bullet', label: 'Bulleted list', hint: 'Simple list', glyph: '-', keys: ['bullet', 'list', 'ul', 'unordered'], run: setBlock('- ') },
  { id: 'numbered', label: 'Numbered list', hint: 'Ordered steps', glyph: '1.', keys: ['numbered', 'ordered', 'ol', 'list', 'steps'], run: setBlock('1. ') },
  { id: 'todo', label: 'Checklist', hint: 'Tasks you can tick off', glyph: '[ ]', keys: ['todo', 'task', 'checkbox', 'check', 'list'], run: setBlock('- [ ] ') },
  { id: 'quote', label: 'Quote', hint: 'Set a passage apart', glyph: '>', keys: ['quote', 'blockquote', 'callout'], run: setBlock('> ') },
  { id: 'divider', label: 'Divider', hint: 'A line between sections', glyph: '---', keys: ['divider', 'rule', 'hr', 'line', 'separator'], run: insert('---\n', undefined, true) },
  { id: 'code', label: 'Code block', hint: 'Fixed-width text', glyph: '```', keys: ['code', 'pre', 'snippet'], run: insert('```\n\n```', [4, 4], true) },
  { id: 'bold', label: 'Bold', hint: 'Strong emphasis', glyph: '**', keys: ['bold', 'strong'], run: insert('**bold**', [2, 6]) },
  { id: 'italic', label: 'Italic', hint: 'Light emphasis', glyph: '*', keys: ['italic', 'emphasis', 'em'], run: insert('*italic*', [1, 7]) },
  { id: 'strike', label: 'Strikethrough', hint: 'Cross something out', glyph: '~~', keys: ['strike', 'strikethrough', 'cross', 'done'], run: insert('~~text~~', [2, 6]) },
  { id: 'link', label: 'Link', hint: 'Text that opens a web page', glyph: '[ ]( )', keys: ['link', 'url', 'href'], run: insert('[text](https://)', [1, 5]) },
  {
    id: 'date',
    label: 'Today’s date',
    get hint() {
      return today()
    },
    get glyph() {
      return String(new Date().getDate())
    },
    keys: ['date', 'today', 'day'],
    run: (ta) => insert(today())(ta)
  },
  {
    id: 'time',
    label: 'Current time',
    get hint() {
      return now()
    },
    glyph: 'h:m',
    keys: ['time', 'now', 'clock'],
    run: (ta) => insert(now())(ta)
  }
]

/** Commands matching what was typed after "/", best matches first. */
export function matchCommands(query: string, commands = SLASH_COMMANDS): SlashCommand[] {
  const q = query.trim().toLowerCase()
  if (!q) return commands
  const score = (c: SlashCommand) => {
    const label = c.label.toLowerCase()
    if (label.startsWith(q)) return 0
    if (c.keys.some((k) => k.startsWith(q))) return 1
    if (label.includes(q) || c.keys.some((k) => k.includes(q))) return 2
    return -1
  }
  return commands
    .map((c) => [c, score(c)] as const)
    .filter(([, s]) => s >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([c]) => c)
}

/**
 * If the caret sits right after "/word" that started at a line start or after
 * a space, return where the "/" is and what follows it.
 */
export function findSlash(value: string, caret: number): { start: number; query: string } | null {
  const lineStart = value.lastIndexOf('\n', caret - 1) + 1
  const before = value.slice(lineStart, caret)
  // "/", then letters or digits with at most one space ("/heading 2"), up to 24 chars.
  const m = before.match(/(?:^|\s)\/([\p{L}\p{N}'’]*(?: [\p{L}\p{N}'’]*)?)$/u)
  if (!m || m[1].length > 24) return null
  return { start: caret - m[1].length - 1, query: m[1] }
}

/** Remove the typed "/query", then run the command. */
export function applyCommand(ta: HTMLTextAreaElement, slashStart: number, cmd: SlashCommand) {
  const caret = ta.selectionStart
  replaceRange(ta, slashStart, caret, '')
  ta.setSelectionRange(slashStart, slashStart)
  cmd.run(ta)
}

/** Pixel position of the caret inside a textarea, relative to the textarea's box. */
export function caretPosition(ta: HTMLTextAreaElement, pos: number): { top: number; left: number; height: number } {
  const style = getComputedStyle(ta)
  const div = document.createElement('div')
  const props = [
    'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariationSettings', 'letterSpacing',
    'lineHeight', 'textTransform', 'wordSpacing', 'textIndent', 'tabSize'
  ] as const
  for (const p of props) div.style[p] = style[p]
  div.style.position = 'absolute'
  div.style.visibility = 'hidden'
  div.style.whiteSpace = 'pre-wrap'
  div.style.overflowWrap = 'anywhere'
  div.style.top = '0'
  div.style.left = '-9999px'
  div.textContent = ta.value.slice(0, pos)
  const mark = document.createElement('span')
  mark.textContent = ta.value.slice(pos) || '.'
  div.appendChild(mark)
  document.body.appendChild(div)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5
  const out = { top: mark.offsetTop - ta.scrollTop, left: mark.offsetLeft - ta.scrollLeft, height: lineHeight }
  div.remove()
  return out
}
