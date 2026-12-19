import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { applyCommand, caretPosition, findSlash, matchCommands, type SlashCommand } from '../slash'

interface Props {
  title: string
  titlePlaceholder: string
  body: string
  /** Text still being heard; shown in the quiet tone after the body. */
  partial: string
  recording: boolean
  /** A skill is writing into the note. */
  streaming: boolean
  preview: boolean
  /** Markdown notes get the "/" formatting menu. */
  markdown: boolean
  notice?: ReactNode
  working?: ReactNode
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onTitle(title: string): void
  onTitleCommit(): void
  onBody(body: string): void
  onScrolled(scrolled: boolean): void
}

marked.setOptions({ gfm: true, breaks: true })

/** The note's first "# Heading" when it just repeats the title shown above it. */
function leadingTitle(src: string, title: string): RegExpMatchArray | null {
  const m = src.match(/^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/)
  return m && m[1].trim().toLowerCase() === title.trim().toLowerCase() ? m : null
}

function renderMarkdown(src: string, title: string): string {
  // Don't show the title twice: skip a leading "# Title" that matches it (the file keeps it).
  const dup = leadingTitle(src, title)
  const body = dup ? src.slice(dup[0].length) : src
  const html = DOMPurify.sanitize(marked.parse(body, { async: false }) as string)
  // Task-list checkboxes are clickable in preview; marked renders them disabled.
  return html.replace(/<input disabled="" type="checkbox"/g, '<input type="checkbox"')
}

/** Flip the nth "- [ ]" / "- [x]" in the source text. */
function toggleTask(src: string, n: number): string {
  let i = -1
  return src.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/gm, (m, a, mark, b) => {
    i++
    return i === n ? `${a}${mark === ' ' ? 'x' : ' '}${b}` : m
  })
}

interface Slash {
  start: number
  query: string
  items: SlashCommand[]
  index: number
  x: number
  y: number
  above: boolean
}

const MENU_W = 248
const MENU_H = 300

export function Editor(props: Props) {
  const { title, body, partial, recording, streaming, preview, textareaRef } = props
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [slash, setSlash] = useState<Slash | null>(null)
  const dismissed = useRef(-1)

  /** Open, update or close the "/" menu from the textarea's current text and caret. */
  function syncSlash(ta: HTMLTextAreaElement) {
    if (!props.markdown || ta.selectionStart !== ta.selectionEnd) return setSlash(null)
    const hit = findSlash(ta.value, ta.selectionStart)
    if (!hit || hit.start === dismissed.current) return setSlash(null)
    const items = matchCommands(hit.query)
    if (items.length === 0) return setSlash(null)
    const box = ta.getBoundingClientRect()
    const c = caretPosition(ta, hit.start)
    const x = Math.min(box.left + c.left, window.innerWidth - MENU_W - 8)
    const below = box.top + c.top + c.height + 4
    const above = below + Math.min(MENU_H, items.length * 44 + 12) > window.innerHeight - 8
    setSlash((prev) => ({
      start: hit.start,
      query: hit.query,
      items,
      index: prev && prev.start === hit.start && prev.query === hit.query ? Math.min(prev.index, items.length - 1) : 0,
      x: Math.max(8, x),
      y: above ? box.top + c.top - 4 : below,
      above
    }))
  }

  function choose(cmd: SlashCommand) {
    const ta = textareaRef.current
    if (!ta || !slash) return
    setSlash(null)
    applyCommand(ta, slash.start, cmd)
  }

  useEffect(() => {
    if (preview || recording || streaming) setSlash(null)
  }, [preview, recording, streaming])

  const shownTitle = title || props.titlePlaceholder
  const html = useMemo(
    () => (preview && !recording && !streaming ? renderMarkdown(body, shownTitle) : ''),
    [preview, recording, streaming, body, shownTitle]
  )

  // While words are arriving, keep the newest ones in view (unless the user scrolled up).
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && (recording || streaming) && stick.current) el.scrollTop = el.scrollHeight
  }, [body, partial, recording, streaming])

  useEffect(() => {
    stick.current = true
  }, [recording, streaming])

  const live = recording || streaming
  const joiner = body && partial ? (/\s$/.test(body) ? '' : ' ') : ''

  return (
    <div
      className={`editor${streaming ? ' streaming' : ''}`}
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        props.onScrolled(el.scrollTop > 2)
        if (slash) setSlash(null)
      }}
    >
      <div className="page">
        <input
          className="title-input"
          value={title}
          placeholder={props.titlePlaceholder}
          aria-label="Note title"
          spellCheck={false}
          onChange={(e) => props.onTitle(e.target.value)}
          onBlur={props.onTitleCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              textareaRef.current?.focus()
            }
          }}
        />
        {props.notice}
        {live ? (
          <div className="prose" aria-live="polite">
            {body}
            {joiner}
            {recording && <span className="live">{partial}</span>}
          </div>
        ) : preview ? (
          <div
            className="md"
            dangerouslySetInnerHTML={{ __html: html }}
            onClick={(e) => {
              const t = e.target as HTMLElement
              if (t instanceof HTMLInputElement && t.type === 'checkbox') {
                const all = [...e.currentTarget.querySelectorAll('input[type="checkbox"]')]
                props.onBody(toggleTask(body, all.indexOf(t)))
              }
            }}
          />
        ) : (
          <textarea
            ref={textareaRef}
            className="body-input"
            value={body}
            placeholder={
              props.markdown
                ? 'Press record and start talking, or type here. Type / for formatting.'
                : 'Press record and start talking, or type here.'
            }
            aria-label="Note text"
            aria-autocomplete={props.markdown ? 'list' : undefined}
            aria-expanded={slash ? true : undefined}
            aria-controls={slash ? 'slash-menu' : undefined}
            aria-activedescendant={slash ? `slash-${slash.items[slash.index].id}` : undefined}
            onChange={(e) => {
              props.onBody(e.target.value)
              syncSlash(e.target)
            }}
            onSelect={(e) => slash && syncSlash(e.currentTarget)}
            onBlur={() => setSlash(null)}
            onKeyDown={(e) => {
              if (!slash) return
              const n = slash.items.length
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const d = e.key === 'ArrowDown' ? 1 : -1
                setSlash({ ...slash, index: (slash.index + d + n) % n })
              } else if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                choose(slash.items[slash.index])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                dismissed.current = slash.start
                setSlash(null)
              }
            }}
          />
        )}
        {props.working}
      </div>
      {slash && (
        <div
          id="slash-menu"
          className={`slash-menu${slash.above ? ' above' : ''}`}
          role="listbox"
          aria-label="Formatting"
          style={{ left: slash.x, top: slash.y }}
          // Keep focus (and the caret) in the textarea while clicking.
          onMouseDown={(e) => e.preventDefault()}
        >
          {slash.items.map((c, i) => (
            <div
              key={c.id}
              id={`slash-${c.id}`}
              role="option"
              aria-selected={i === slash.index}
              className="slash-item"
              ref={(el) => {
                if (el && i === slash.index) el.scrollIntoView({ block: 'nearest' })
              }}
              onMouseEnter={() => setSlash({ ...slash, index: i })}
              onClick={() => choose(c)}
            >
              <span className="glyph" aria-hidden>
                {c.glyph}
              </span>
              <span className="l">{c.label}</span>
              {c.hint && <span className="h">{c.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
