#!/usr/bin/env python3
"""
Clean up painted badge PNGs (apps/mobile/assets/badges) so they render well at any size.

What it fixes:
  * Round medallions whose frame runs past the canvas (cut flat on four sides), or that
    carry a baked-in drop shadow: re-cut to a clean anti-aliased circle fitted to the art.
  * See-through blotches inside a medallion's dark disc (left by background removal):
    filled with the disc's own colour.
  * Faint haze and halos around free-form icons: alpha below a floor is dropped and the
    rest is rescaled, so soft edges stay soft.
  * Stray specks floating off free-form icons (detached bits smaller than SPECK of the art).
  * Inconsistent padding: every badge is re-centred on a square canvas with the same margin,
    so the app can draw them all at full size with no per-badge crop.

Usage:
  python3 tools/clean-badges.py <in_dir> <out_dir> [file.png ...]
Run it on a new badge before adding it. Needs Pillow.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageStat

SIZE = 1024
MARGIN = 0.02          # transparent margin on each side, as a share of the canvas
ALPHA_FLOOR = 48       # alpha below this is haze, not art
SPECK = 0.005          # detached pieces smaller than this share of the art are removed

# Round medallions: re-cut to a circle. Value: fill see-through holes in the disc.
DISCS = {
    'agility-athlete.png': False,
    'complete-athlete.png': False,
    'distance-specialist.png': False,
    'endurance-athlete.png': False,
    'habit-builder.png': True,
    'mind.png': False,
    'specialist.png': False,
    'strategist.png': False,
}


def drop_haze(img: Image.Image) -> Image.Image:
    r, g, b, a = img.split()
    a = a.point(lambda v: 0 if v < ALPHA_FLOOR else round((v - ALPHA_FLOOR) * 255 / (255 - ALPHA_FLOOR)))
    return Image.merge('RGBA', (r, g, b, a))


def drop_specks(img: Image.Image) -> tuple[Image.Image, int]:
    """Remove detached pieces much smaller than the art. Returns the image and how many were removed."""
    w, h = img.size
    alpha = img.getchannel('A')
    solid = alpha.point(lambda v: 1 if v > 0 else 0).load()
    label = [[0] * w for _ in range(h)]
    sizes: list[int] = [0]
    for y in range(h):
        for x in range(w):
            if not solid[x, y] or label[y][x]:
                continue
            n = len(sizes)
            sizes.append(0)
            stack = [(x, y)]
            label[y][x] = n
            while stack:
                px, py = stack.pop()
                sizes[n] += 1
                for nx, ny in ((px + 1, py), (px - 1, py), (px, py + 1), (px, py - 1)):
                    if 0 <= nx < w and 0 <= ny < h and solid[nx, ny] and not label[ny][nx]:
                        label[ny][nx] = n
                        stack.append((nx, ny))
    total = sum(sizes)
    small = {i for i, size in enumerate(sizes) if i and size < total * SPECK}
    if not small:
        return img, 0
    a = alpha.load()
    for y in range(h):
        row = label[y]
        for x in range(w):
            if row[x] in small:
                a[x, y] = 0
    out = img.copy()
    out.putalpha(alpha)
    return out, len(small)


def circle_mask(size: tuple[int, int], cx: float, cy: float, r: float, ss: int = 4) -> Image.Image:
    big = Image.new('L', (size[0] * ss, size[1] * ss), 0)
    ImageDraw.Draw(big).ellipse([(cx - r) * ss, (cy - r) * ss, (cx + r) * ss, (cy + r) * ss], fill=255)
    return big.resize(size, Image.LANCZOS)


def fit_circle(img: Image.Image) -> tuple[float, float, float]:
    """Centre and radius of the medallion: its solid extent, never past the canvas."""
    w, h = img.size
    left, top, right, bottom = img.getchannel('A').point(lambda v: 255 if v > 250 else 0).getbbox()
    cx, cy = (left + right) / 2, (top + bottom) / 2
    r = min((right - left) / 2, (bottom - top) / 2, cx, cy, w - cx, h - cy) - 3
    return cx, cy, r


def recut_disc(img: Image.Image, fill_holes: bool) -> Image.Image:
    cx, cy, r = fit_circle(img)
    if fill_holes:
        # The disc colour: the darkest solid pixels inside the circle.
        inner = circle_mask(img.size, cx, cy, r * 0.8, ss=1)
        solid = img.getchannel('A').point(lambda v: 255 if v > 250 else 0)
        rgb = img.convert('RGB')
        dark = rgb.convert('L').point(lambda v: 255 if v < 70 else 0)
        sel = Image.composite(Image.composite(dark, Image.new('L', img.size, 0), solid), Image.new('L', img.size, 0), inner)
        colour = tuple(round(c) for c in ImageStat.Stat(rgb, sel).median) if sel.getbbox() else (30, 30, 30)
        under = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(under).ellipse([cx - r, cy - r, cx + r, cy + r], fill=colour + (255,))
        under.alpha_composite(img)
        img = under
    out = img.copy()
    out.putalpha(Image.composite(img.getchannel('A'), Image.new('L', img.size, 0), circle_mask(img.size, cx, cy, r)))
    return out


def normalise(img: Image.Image) -> Image.Image:
    bbox = img.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
    art = img.crop(bbox)
    side = round(max(art.size) / (1 - 2 * MARGIN))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(art, ((side - art.width) // 2, (side - art.height) // 2))
    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def clean(path: Path) -> tuple[Image.Image, int]:
    img = drop_haze(Image.open(path).convert('RGBA'))
    specks = 0
    if path.name in DISCS:
        img = recut_disc(img, DISCS[path.name])
    else:
        img, specks = drop_specks(img)
    return normalise(img), specks


def main() -> None:
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    names = sys.argv[3:] or sorted(p.name for p in src.glob('*.png'))
    dst.mkdir(parents=True, exist_ok=True)
    for name in names:
        img, specks = clean(src / name)
        img.save(dst / name, optimize=True)
        print(f'cleaned {name}' + (f' ({specks} stray specks removed)' if specks else ''))


if __name__ == '__main__':
    main()
