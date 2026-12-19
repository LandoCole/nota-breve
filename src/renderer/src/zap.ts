/**
 * The Vaporize animation. Each target is struck by a glowing scan line that
 * sweeps left to right; behind the line the element is clipped away and its
 * edge sheds ink-coloured particles that drift up and to the right, then fade.
 * Targets go one after another, starting with the one nearest `from`.
 *
 * Particles are drawn on one full-window canvas that outlives the elements:
 * the promise resolves once every element is swept away (so the app can
 * remove them) while the dust keeps drifting. It resolves with `restore`,
 * which brings back anything still on screen, for when the delete failed.
 */

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
}

interface Strike {
  el: HTMLElement
  rect: DOMRect
  start: number
  duration: number
}

const SWEEP_MS = 420
const STAGGER_MS = 55
const MAX_TOTAL_MS = 1300
const MAX_PARTICLES = 2600

export function zap(targets: HTMLElement[], from?: { x: number; y: number }): Promise<() => void> {
  const els = targets.filter((el) => el.isConnected && el.getClientRects().length > 0)
  if (els.length === 0) return Promise.resolve(() => {})

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    // A plain fade, all at once.
    const fades = els.map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }))
    return Promise.all(fades.map((f) => f.finished)).then(() => () => fades.forEach((f) => f.cancel()))
  }

  const styles = getComputedStyle(document.documentElement)
  const ink = styles.getPropertyValue('--ink').trim() || '#1d1d1c'

  // Nearest to the button first, so the zap travels away from where it was triggered.
  const origin = from ?? { x: 0, y: window.innerHeight }
  const distance = (r: DOMRect) => Math.hypot(r.left + r.width / 2 - origin.x, r.top + r.height / 2 - origin.y)
  const ordered = els.map((el) => ({ el, rect: contentRect(el) })).sort((a, b) => distance(a.rect) - distance(b.rect))
  // Keep the whole run short however many notes there are.
  const stagger = Math.min(STAGGER_MS, (MAX_TOTAL_MS - SWEEP_MS) / Math.max(1, ordered.length - 1))
  const strikes: Strike[] = ordered.map(({ el, rect }, i) => ({
    el,
    rect,
    start: i * stagger,
    // Big targets (the open note) sweep a little slower.
    duration: SWEEP_MS * Math.min(1.8, Math.max(1, rect.width * rect.height / 60000))
  }))

  const dpr = window.devicePixelRatio || 1
  const canvas = document.createElement('canvas')
  canvas.className = 'zap-canvas'
  canvas.width = Math.round(window.innerWidth * dpr)
  canvas.height = Math.round(window.innerHeight * dpr)
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)

  // Clip each element away behind its scan line, in step with the canvas.
  const clips = strikes.map((s) =>
    s.el.animate(
      [
        { clipPath: 'inset(0 0 0 0)', filter: 'blur(0px)' },
        { clipPath: 'inset(0 0 0 100%)', filter: 'blur(0.6px)' }
      ],
      { duration: s.duration, delay: s.start, easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'forwards' }
    )
  )

  const particles: Particle[] = []
  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

  const restore = () => clips.forEach((c) => c.cancel())

  return new Promise((resolve) => {
    let swept = false
    // Animation frames stop while the window is hidden; finish on a timer then.
    const total = Math.max(...strikes.map((s) => s.start + s.duration))
    const fallback = window.setTimeout(() => {
      swept = true
      for (const c of clips) c.finish()
      canvas.remove()
      resolve(restore)
    }, total + 400)
    const t0 = performance.now()
    let last = t0

    const frame = (now: number) => {
      const t = now - t0
      const dt = Math.min(2.5, (now - last) / 16.67) // in 60 fps frames
      last = now
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // Scan lines, and new particles shed at each line.
      let active = false
      for (const s of strikes) {
        const p = (t - s.start) / s.duration
        if (p < 0) {
          active = true
          continue
        }
        if (p > 1) continue
        active = true
        const { left, top, width, height } = s.rect
        const x = left + width * ease(p)

        const shed = Math.min(40, Math.ceil(height / 4)) * dt
        for (let i = 0; i < shed && particles.length < MAX_PARTICLES; i++) {
          const max = 38 + Math.random() * 48
          particles.push({
            x: x - Math.random() * 6,
            y: top + Math.random() * height,
            vx: 0.6 + Math.random() * 2.6,
            vy: -0.3 - Math.random() * 1.4,
            life: max,
            max,
            size: 0.6 + Math.random() * 1.8
          })
        }

        // The line itself: bright core, soft glow, fading in and out.
        const a = Math.sin(Math.PI * Math.min(1, p * 1.15))
        ctx.save()
        ctx.globalAlpha = 0.9 * a
        ctx.shadowColor = ink
        ctx.shadowBlur = 14
        ctx.fillStyle = ink
        ctx.fillRect(x - 1, top - 3, 2, height + 6)
        // A soft wash trailing the line, fading out to the left.
        const wash = ctx.createLinearGradient(x - 26, 0, x, 0)
        wash.addColorStop(0, 'transparent')
        wash.addColorStop(1, ink)
        ctx.shadowBlur = 0
        ctx.globalAlpha = 0.12 * a
        ctx.fillStyle = wash
        ctx.fillRect(x - 26, top, 26, height)
        ctx.restore()
      }

      // Drift: a little lift and jitter, slowing down, shrinking and fading out.
      ctx.fillStyle = ink
      for (let i = particles.length - 1; i >= 0; i--) {
        const q = particles[i]
        q.life -= dt
        if (q.life <= 0) {
          particles[i] = particles[particles.length - 1]
          particles.pop()
          continue
        }
        q.vx = q.vx * 0.985 + (Math.random() - 0.5) * 0.25
        q.vy = q.vy * 0.985 - 0.02 + (Math.random() - 0.5) * 0.25
        q.x += q.vx * dt
        q.y += q.vy * dt
        const k = q.life / q.max
        ctx.globalAlpha = k * 0.85
        const size = q.size * (0.4 + 0.6 * k)
        ctx.fillRect(q.x, q.y, size, size)
      }
      ctx.globalAlpha = 1

      if (!active && !swept) {
        swept = true
        window.clearTimeout(fallback)
        resolve(restore)
      }
      if ((active || particles.length > 0) && canvas.isConnected) requestAnimationFrame(frame)
      else canvas.remove()
    }
    requestAnimationFrame(frame)
  })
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
