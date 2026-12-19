export const UNTITLED = 'Untitled'

/** Make a title safe to use as a file name on macOS and Windows. */
export function sanitizeTitle(title: string): string {
  const clean = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim()
  // Windows reserves these device names regardless of extension.
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean)) return `${clean} note`
  return clean || UNTITLED
}

/** Build a short title from the first words of a note's text. */
export function titleFromText(text: string, maxWords = 6): string {
  const firstLine =
    text
      .split('\n')
      .map((l) => l.replace(/^#+\s*|^[-*>]\s*|[*_`]/g, '').trim())
      .find((l) => l.length > 0) ?? ''
  const sentence = firstLine.split(/(?<=[.!?])\s/)[0]
  const words = sentence.replace(/[.!?,;:]+$/, '').split(/\s+/).slice(0, maxWords)
  return sanitizeTitle(words.join(' '))
}

export function isUntitled(title: string): boolean {
  return /^Untitled( \d+)?$/.test(title)
}
