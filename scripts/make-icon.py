# Renders resources/icon.png (macOS/Linux) and, with --win, resources/icon-win.png: a voice waveform turning into lines of text ("voice to Note").
from PIL import Image, ImageDraw, ImageFilter
import sys
S = 1024; k = 4; W = S * k
WIN = '--win' in sys.argv  # Windows: full-bleed tile, no shadow
INK = (29, 29, 28, 255); PAPER = (246, 246, 245, 255); RULE = (227, 227, 224, 255)
img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
# Tile with a soft drop shadow (macOS icon grid: 824px tile on a 1024 canvas).
m, r = (24 * k, 200 * k) if WIN else (100 * k, 185 * k)
if not WIN:
    sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([m, m + 14 * k, W - m, W - m + 14 * k], r, fill=(0, 0, 0, 64))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(20 * k)))
d = ImageDraw.Draw(img)
d.rounded_rectangle([m, m, W - m, W - m], r, fill=PAPER, outline=RULE, width=3 * k)

g = 1.22 if WIN else 1.0  # glyph scale: the Windows tile is bigger
cy = 512 * k
bw = int(44 * k * g)  # stroke weight shared by bars and lines
def bar(x, h):  # vertical waveform bar centred on cy
    d.rounded_rectangle([x, cy - h // 2, x + bw, cy + h // 2], bw // 2, fill=INK)
def line(x, y, w):  # horizontal text line
    d.rounded_rectangle([x, y - bw // 2, x + w, y + bw // 2], bw // 2, fill=INK)

# Waveform on the left: rising then settling.
x0 = int(512 * k - 250 * k * g); gap = int(74 * k * g)
for i, h in enumerate([150, 330, 230, 400]):
    bar(x0 + i * gap, int(h * k * g))
# Text lines on the right: the speech has become a note.
lx = x0 + 4 * gap + int(30 * k * g)
for dy, w in [(-110, 210), (0, 170), (110, 120)]:
    line(lx, cy + int(dy * k * g), int(w * k * g))

img = img.resize((S, S), Image.LANCZOS)
img.save('resources/icon-win.png' if WIN else 'resources/icon.png')
