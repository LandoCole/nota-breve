# Renders the app icon, the Breve mark: a lowercase n (for nota) with its own
# arch turned over above it as a breve, the sign of a short vowel. The n's right
# leg stops short and breaks into dust. Short notes that are meant to go.
#   python3 scripts/make-icon.py          -> resources/icon.png (macOS/Linux)
#   python3 scripts/make-icon.py --win    -> resources/icon-win.png (full-bleed tile)
#   python3 scripts/make-icon.py --out x  -> write somewhere else (for previews)
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 1024; k = 4; W = S * k
WIN = '--win' in sys.argv
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else (
    'resources/icon-win.png' if WIN else 'resources/icon.png')
INK = (29, 29, 28, 255); PAPER = (246, 246, 245, 255); RULE = (227, 227, 224, 255)
DUST = [INK, (74, 74, 71, 255), (122, 122, 117, 255), (168, 168, 162, 255)]  # ink fading to paper

img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
m, r = (24 * k, 200 * k) if WIN else (100 * k, 185 * k)
if not WIN:  # macOS tile with a soft drop shadow (824 px tile on a 1024 canvas)
    sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([m, m + 14 * k, W - m, W - m + 14 * k], r, fill=(0, 0, 0, 64))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(20 * k)))
ImageDraw.Draw(img).rounded_rectangle([m, m, W - m, W - m], r, fill=PAPER, outline=RULE, width=3 * k)

# The mark is drawn on a 100-unit grid that spans the tile.
unit = (W - 2 * m) / 100
P = lambda v: m + v * unit       # grid position -> pixels
L = lambda v: v * unit           # grid length -> pixels

STROKE, R = 9, 16                # stroke and radius (centre line), shared by breve and arch
LEFT, RIGHT = 34, 66             # leg centre lines
h = STROKE / 2

# Solid ink goes through one mask, so the arch and legs meet without seams.
mask = Image.new('L', (W, W), 0)
md = ImageDraw.Draw(mask)

def half_ring(cy, lower):
    """A half circle of the mark's stroke, centred on (50, cy), with square ends."""
    a, b = (0, 180) if lower else (180, 360)
    for rad, fill in ((R + h, 255), (R - h, 0)):
        md.pieslice([P(50 - rad), P(cy - rad), P(50 + rad), P(cy + rad)], a, b, fill=fill)

half_ring(14, lower=True)        # the breve: the n's arch turned over
half_ring(60, lower=False)       # the n's arch
md.rectangle([P(LEFT - h), P(60) - k, P(LEFT + h), P(82)], fill=255)    # left leg, full length
md.rectangle([P(RIGHT - h), P(60) - k, P(RIGHT + h), P(70)], fill=255)  # right leg, 12 u short

ink = Image.new('RGBA', (W, W), (0, 0, 0, 0))
ink.paste(INK, mask=mask)
d = ImageDraw.Draw(ink)
for (x, y, s), c in zip([(61.5, 71.5, 4.5), (66, 74.5, 4.5), (62.5, 79, 3.6), (67.5, 82.5, 3)], DUST):
    d.rectangle([P(x), P(y), P(x + s), P(y + s)], fill=c)            # and then dust

img = Image.alpha_composite(img, ink)
img.resize((S, S), Image.BOX).save(OUT)  # box: no ringing on straight edges
