# Renders the app icon: three lines of a note, each breaking apart into dust as
# it runs to the right. Short notes that are meant to go.
#   python3 scripts/make-icon.py          -> resources/icon.png (macOS/Linux)
#   python3 scripts/make-icon.py --win    -> resources/icon-win.png (full-bleed tile)
#   python3 scripts/make-icon.py --out x  -> write somewhere else (for previews)
import random
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 1024; k = 4; W = S * k
WIN = '--win' in sys.argv
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else (
    'resources/icon-win.png' if WIN else 'resources/icon.png')
INK = (29, 29, 28); PAPER = (246, 246, 245, 255); RULE = (227, 227, 224, 255)

img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
m, r = (24 * k, 200 * k) if WIN else (100 * k, 185 * k)
if not WIN:  # macOS tile with a soft drop shadow (824 px tile on a 1024 canvas)
    sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([m, m + 14 * k, W - m, W - m + 14 * k], r, fill=(0, 0, 0, 64))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(20 * k)))
ImageDraw.Draw(img).rounded_rectangle([m, m, W - m, W - m], r, fill=PAPER, outline=RULE, width=3 * k)

g = 1.2 if WIN else 1.0          # glyph scale: the Windows tile is bigger
u = lambda v: int(v * k * g)     # design units (on the 1024 grid) -> pixels
cx, cy = 512 * k, 528 * k        # a touch low: the dust rises
X0 = cx - u(262)                 # left edge of the lines
T = u(54)                        # line thickness

ink = Image.new('RGBA', (W, W), (0, 0, 0, 0))
d = ImageDraw.Draw(ink)

def shade(a):
    """Ink faded toward the paper, as a solid colour (no dark seams where bits touch)."""
    return tuple(int(c * a + p * (1 - a)) for c, p in zip(INK, PAPER[:3])) + (255,)

rng = random.Random(11)
# (y offset, solid length, crumble length) for each line, top to bottom.
lines = [(-118, 330, 190), (0, 230, 230), (118, 150, 250)]
ROWS = 3                                     # the line's thickness splits into 3 rows of fragments
for dy, solid, crumble in lines:
    y = cy + u(dy)
    xs = X0 + u(solid)
    # Solid part, with a square right end where it starts to break.
    d.rounded_rectangle([X0, y - T / 2, xs, y + T / 2], T / 2, fill=INK + (255,))
    d.rectangle([xs - T / 2, y - T / 2, xs, y + T / 2], fill=INK + (255,))
    cell = T / ROWS
    cols = int(u(crumble) / cell)
    for c in range(cols):
        t = c / cols                          # 0 at the break, 1 at the end of the trail
        keep = 1 - t ** 0.7 * 0.92            # fewer fragments further out
        for row in range(ROWS):
            if rng.random() > keep:
                continue
            # Fragments loosen: they drift up and right, more the further out they are.
            dx = u(40) * t ** 1.5 + u(5) * (rng.random() - 0.5) * t
            lift = u(85) * t ** 1.7 + u(10) * (rng.random() - 0.5) * t
            # Right at the break the fragments still touch; they shrink as they drift.
            size = cell * (1.02 - 0.55 * t ** 1.1) * (1 + 0.25 * (rng.random() - 0.5) * min(1, t * 4))
            fx = xs + c * cell + cell / 2 + dx
            fy = y - T / 2 + row * cell + cell / 2 - lift
            a = 1 - 0.8 * t ** 1.1
            d.rectangle([fx - size / 2, fy - size / 2, fx + size / 2, fy + size / 2], fill=shade(a))

img = Image.alpha_composite(img, ink)
img.resize((S, S), Image.LANCZOS).save(OUT)
