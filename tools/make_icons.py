"""Draws the Ascensis crest (original artwork) and exports the app icon set.

Usage: python3 make_icons.py <output_dir>
"""
import math
import sys
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1]
SS = 4  # supersampling factor for smooth edges
INK = (11, 13, 20, 255)
GOLD = (217, 183, 106, 255)
GOLD_SOFT = (217, 183, 106, 46)


def shield(cx, cy, s):
    """Shield outline as a polygon, sampled from the same curve as the in-app crest (64-unit box)."""
    pts = []
    # top: point at centre, shoulders out to the sides
    pts += [(32, 5), (54, 13), (54, 30)]
    # right side curving in to the tip
    for t in [i / 16 for i in range(1, 17)]:
        # quadratic-ish curve from (54,30) to (32,59) bulging outward
        x = (1 - t) ** 2 * 54 + 2 * (1 - t) * t * 52 + t ** 2 * 32
        y = (1 - t) ** 2 * 30 + 2 * (1 - t) * t * 50 + t ** 2 * 59
        pts.append((x, y))
    for t in [i / 16 for i in range(1, 17)]:
        x = (1 - t) ** 2 * 32 + 2 * (1 - t) * t * 12 + t ** 2 * 10
        y = (1 - t) ** 2 * 59 + 2 * (1 - t) * t * 50 + t ** 2 * 30
        pts.append((x, y))
    pts += [(10, 13)]
    return [(cx + (x - 32) * s, cy + (y - 32) * s) for x, y in pts]


def star(cx, cy, r):
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.42
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    return pts


def crest(size, color=GOLD, fill=GOLD_SOFT, scale=0.74):
    """The crest on a transparent canvas of `size` px."""
    n = size * SS
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = n * scale / 64
    cx, cy = n / 2, n / 2
    w = max(2, int(2.2 * s))
    outline = shield(cx, cy, s)
    d.polygon(outline, fill=fill)
    d.line(outline + [outline[0]], fill=color, width=w, joint='curve')
    # three chevrons
    for i in range(3):
        y = cy + (44 - 32 - i * 7) * s
        d.line([(cx - 9 * s, y), (cx, y - 6 * s), (cx + 9 * s, y)], fill=color, width=w, joint='curve')
    d.polygon(star(cx, cy - 13 * s, 5.2 * s), fill=color)
    return img.resize((size, size), Image.LANCZOS)


def background(size):
    """Ink background with one soft glow from above — the app's only gradient."""
    img = Image.new('RGBA', (size, size), INK)
    glow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    r = int(size * 0.62)
    g.ellipse([size // 2 - r, -r // 2 - int(size * 0.1), size // 2 + r, r + r // 2 - int(size * 0.1)], fill=(217, 183, 106, 24))
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.2))
    return Image.alpha_composite(img, glow)


# App icon: opaque, crest centred.
icon = background(1024)
icon.alpha_composite(crest(1024, scale=0.66))
icon.convert('RGB').save(f'{OUT}/icon.png')

# Android adaptive icon: foreground must sit inside the central 66% safe zone.
crest(1024, scale=0.46).save(f'{OUT}/android-icon-foreground.png')
crest(1024, color=(255, 255, 255, 255), fill=(255, 255, 255, 40), scale=0.46).save(f'{OUT}/android-icon-monochrome.png')

# Splash mark and favicon.
crest(512, scale=0.8).save(f'{OUT}/splash-icon.png')
fav = background(96)
fav.alpha_composite(crest(96, scale=0.8))
fav.resize((48, 48), Image.LANCZOS).save(f'{OUT}/favicon.png')
print('icons written to', OUT)
