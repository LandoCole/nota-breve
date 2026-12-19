/**
 * The Vaporize animation. Each target bursts in place: its text turns into
 * dust where it stands (one grain per few pixels of the actual letters, in
 * the text's own colour), the element vanishes, and the dust blows outward
 * from the element's middle, slows, lifts a little and fades. Targets pop one
 * after another in a quick ripple, starting with the one nearest `from`.
 *
 * Dust is drawn on one full-window canvas that outlives the elements: the
 * promise resolves once every element has popped (so the app can remove
 * them) while the dust keeps drifting. It resolves with `restore`, which
 * brings back anything still on screen, for when the delete failed.
 */

interface Grain {
  x: number
  y: number
  color: string
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  delay: number
  life: number
  max: number
  size: number
  color: string
}

interface Burst {
  el: HTMLElement
  rect: DOMRect
  grains: Grain[]
  start: number
  fired: boolean
}

const RIPPLE_MS = 420 // from the first pop to the last, however many targets
const STAGGER_MS = 30
const FADE_MS = 140 // how long an element takes to give way to its dust
const MAX_PARTICLES = 9000
const STEP = 2 // sample every STEP css pixels of the letters

export function zap(targets: HTMLElement[], from?: { x: number; y: number }): Promise<() => void> {
  const els = targets.filter((el) => el.isConnected && el.getClientRects().length > 0)
  if (els.length === 0) return Promise.resolve(() => {})

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    // A plain fade, all at once.
    const fades = els.map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }))
    return Promise.all(fades.map((f) => f.finished)).then(() => () => fades.forEach((f) => f.cancel()))
  }

  // Sample every target's letters now, while they are still on screen.
  const owner = new Set(els)
  let sampled = els.map((el) => ({ el, rect: contentRect(el), grains: sample(el, owner) }))
  const total = sampled.reduce((n, s) => n + s.grains.length, 0)
  if (total > MAX_PARTICLES) {
    const keep = MAX_PARTICLES / total
    sampled = sampled.map((s) => ({ ...s, grains: s.grains.filter(() => Math.random() < keep) }))
  }

  // Nearest to the button first, so the pops ripple away from where it was triggered.
  const origin = from ?? { x: 0, y: window.innerHeight }
  const distance = (r: DOMRect) => Math.hypot(r.left + r.width / 2 - origin.x, r.top + r.height / 2 - origin.y)
  sampled.sort((a, b) => distance(a.rect) - distance(b.rect))
  const stagger = Math.min(STAGGER_MS, RIPPLE_MS / Math.max(1, sampled.length - 1))
  const bursts: Burst[] = sampled.map((s, i) => ({ ...s, start: i * stagger, fired: false }))

  const dpr = window.devicePixelRatio || 1
  const canvas = document.createElement('canvas')
  canvas.className = 'zap-canvas'
  canvas.width = Math.round(window.innerWidth * dpr)
  canvas.height = Math.round(window.innerHeight * dpr)
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)

  // Each element flares, blurs and gives way to its dust at its moment.
  const fades = bursts.map((b) =>
    b.el.animate(
      [
        { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' },
        { opacity: 0.55, filter: 'blur(0.6px)', transform: 'scale(1.015)', offset: 0.35 },
        { opacity: 0, filter: 'blur(2px)', transform: 'scale(1.03)' }
      ],
      { duration: FADE_MS, delay: b.start, easing: 'ease-out', fill: 'forwards' }
    )
  )
  const restore = () => fades.forEach((f) => f.cancel())

  const particles: Particle[] = []
  const fire = (b: Burst) => {
    b.fired = true
    const { left, top, width, height } = b.rect
    const cx = left + width / 2
    const cy = top + height / 2
    // Small targets kick harder relative to their size; big ones (the open note) spread wider.
    const kick = 1.6 + Math.min(2.2, Math.sqrt(width * height) / 120)
    for (const g of b.grains) {
      // Outward from the middle, measured against the element's shape so tall and wide ones both open up.
      let dx = (g.x - cx) / Math.max(1, width / 2)
      let dy = (g.y - cy) / Math.max(1, height / 2)
      const len = Math.hypot(dx, dy) || 1
      dx /= len
      dy /= len
      const speed = kick * (0.35 + Math.random() * 0.9) * (0.5 + 0.5 * Math.min(1, len))
      const max = 34 + Math.random() * 46
      particles.push({
        x: g.x,
        y: g.y,
        vx: dx * speed + (Math.random() - 0.5) * 0.9,
        vy: dy * speed * 0.8 + (Math.random() - 0.5) * 0.9 - 0.4,
        delay: Math.random() * 3,
        life: max,
        max,
        size: 0.9 + Math.random() * 1.3,
        color: g.color
      })
    }
  }

  return new Promise((resolve) => {
    let popped = false
    // Animation frames stop while the window is hidden; finish on a timer then.
    const end = Math.max(...bursts.map((b) => b.start)) + FADE_MS
    const fallback = window.setTimeout(() => {
      popped = true
      for (const f of fades) f.finish()
      canvas.remove()
      resolve(restore)
    }, end + 400)
    const t0 = performance.now()
    let last = t0

    const frame = (now: number) => {
      const t = now - t0
      const dt = Math.min(2.5, (now - last) / 16.67) // in 60 fps frames
      last = now
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      for (const b of bursts) if (!b.fired && t >= b.start) fire(b)

      // Burst, then drag slows it to a drift that lifts, wanders, shrinks and fades.
      const drag = Math.pow(0.9, dt)
      for (let i = particles.length - 1; i >= 0; i--) {
        const q = particles[i]
        if (q.delay > 0) {
          q.delay -= dt
        } else {
          q.life -= dt
          if (q.life <= 0) {
            particles[i] = particles[particles.length - 1]
            particles.pop()
            continue
          }
          q.vx = q.vx * drag + (Math.random() - 0.5) * 0.18 * dt
          q.vy = q.vy * drag + ((Math.random() - 0.5) * 0.18 - 0.035) * dt
          q.x += q.vx * dt
          q.y += q.vy * dt
        }
        const k = q.life / q.max
        ctx.globalAlpha = Math.min(1, k * 1.3) * 0.9
        ctx.fillStyle = q.color
        const size = q.size * (0.35 + 0.65 * k)
        ctx.fillRect(q.x, q.y, size, size)
      }
      ctx.globalAlpha = 1

      if (!popped && t >= end) {
        popped = true
        window.clearTimeout(fallback)
        resolve(restore)
      }
      if ((!popped || particles.length > 0) && canvas.isConnected) requestAnimationFrame(frame)
      else canvas.remove()
    }
    requestAnimationFrame(frame)
  })
}

/**
 * Where the letters of an element are: its text is redrawn word by word onto
 * a scratch canvas at the same place and in the same font, and every STEP-th
 * inked pixel becomes a grain. Text inside a nested target belongs to that
 * target instead. Elements with no text become a light scatter over their box.
 */
function sample(el: HTMLElement, owners: Set<HTMLElement>): Grain[] {
  const rect = contentRect(el)
  const w = Math.ceil(rect.width)
  const h = Math.ceil(rect.height)
  if (w < 1 || h < 1) return []
  const scratch = document.createElement('canvas')
  scratch.width = w
  scratch.height = h
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!
  ctx.textBaseline = 'alphabetic'
  const colors: string[] = []
  // Colours go in the red channel as an index, so each grain keeps its text's colour.
  const paint = (style: CSSStyleDeclaration) => {
    let i = colors.indexOf(style.color)
    if (i < 0) i = colors.push(style.color) - 1
    ctx.fillStyle = `rgb(${i + 1},0,0)`
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  }
  const put = (text: string, box: { left: number; top: number; height: number }) => {
    const m = ctx.measureText(text)
    const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent
    const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent
    const baseline = box.top - rect.top + (box.height - (ascent + descent)) / 2 + ascent
    ctx.fillText(text, box.left - rect.left, baseline)
  }

  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    const style = getComputedStyle(el)
    paint(style)
    const padL = parseFloat(style.paddingLeft) || 0
    const padT = parseFloat(style.paddingTop) || 0
    const lineH = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5
    const lines = el instanceof HTMLInputElement ? [el.value] : wrap(ctx, el.value, w - padL * 2)
    const top0 = el instanceof HTMLInputElement ? rect.top + (h - lineH) / 2 : rect.top + padT - el.scrollTop
    lines.forEach((line, i) => put(line, { left: rect.left + padL, top: top0 + i * lineH, height: lineH }))
  } else {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!parent || !node.textContent?.trim() || nearestOwner(parent, owners) !== el) continue
      const style = getComputedStyle(parent)
      if (style.visibility === 'hidden' || style.opacity === '0') continue
      paint(style)
      const text = node.textContent
      const re = /\S+/g
      for (let m = re.exec(text); m; m = re.exec(text)) {
        range.setStart(node, m.index)
        range.setEnd(node, m.index + m[0].length)
        const box = range.getClientRects()[0]
        if (!box || box.right <= rect.left || box.left >= rect.right || box.bottom <= rect.top || box.top >= rect.bottom) continue
        put(m[0], box)
      }
    }
  }

  const data = ctx.getImageData(0, 0, w, h).data
  const grains: Grain[] = []
  for (let y = 0; y < h; y += STEP) {
    for (let x = 0; x < w; x += STEP) {
      const o = (y * w + x) * 4
      if (data[o + 3] < 90) continue
      grains.push({ x: rect.left + x + Math.random() * STEP, y: rect.top + y + Math.random() * STEP, color: colors[data[o] - 1] ?? colors[0] })
    }
  }
  if (grains.length === 0) {
    // No text (an icon, a rule): a light scatter over the box.
    const color = getComputedStyle(el).color
    const n = Math.min(80, Math.round((w * h) / 90))
    for (let i = 0; i < n; i++) grains.push({ x: rect.left + Math.random() * w, y: rect.top + Math.random() * h, color })
  }
  return grains
}

function nearestOwner(node: HTMLElement, owners: Set<HTMLElement>): HTMLElement | null {
  for (let n: HTMLElement | null = node; n; n = n.parentElement) if (owners.has(n)) return n
  return null
}

/** Break text into lines the way a text field would, by words, at `width`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const next = line + word
      if (line && ctx.measureText(next).width > width && word.trim()) {
        out.push(line.trimEnd())
        line = word
      } else {
        line = next
      }
    }
    out.push(line)
  }
  return out
}

/** The element's box, but for a text field only as tall as its text (not its min-height). */
function contentRect(el: HTMLElement): DOMRect {
  const r = el.getBoundingClientRect()
  if (!(el instanceof HTMLTextAreaElement)) return r
  const { minHeight, height } = el.style
  el.style.minHeight = '0'
  el.style.height = '0'
  const h = el.scrollHeight
  el.style.minHeight = minHeight
  el.style.height = height
  return new DOMRect(r.x, r.y, r.width, Math.min(r.height, Math.max(h, 24)))
}
