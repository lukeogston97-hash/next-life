"""Draws the fern frond texture: public/assets/plants/fern.webp (our own, made here, no outside source).

A frond is a central stem with leaflets down both sides, widest about a third of the way up and tapering to
the tip, each leaflet lobed along its edges, with clear gaps between them so the frond still looks like a
fern from a few metres away. Drawn three times bigger and shrunk, so the edges are smooth.

    python3 tools/plants/fern.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 512, 1024
SS = 3
OUT = Path(__file__).resolve().parents[2] / 'public' / 'assets' / 'plants' / 'fern.webp'

rng = random.Random(4711)


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def frond_width(t: float) -> float:
    """Half the frond's width (a share of the image width) at t: 0 at the base, 1 at the tip."""
    if t <= 0 or t >= 1:
        return 0.0
    return 0.48 * math.sin(math.pi * t ** 0.7) ** 0.8 * (1 - t) ** 0.25


def stem_at(t: float):
    """Where the stem is at t, in big-image pixels: a gentle curve from the base to the tip."""
    x = 0.5 + 0.035 * math.sin(t * math.pi * 0.9) - 0.02 * t
    y = 0.985 - 0.97 * t
    return x * W * SS, y * H * SS


def draw():
    img = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    base_green = (88, 122, 42)
    young = (132, 164, 62)
    old = (112, 108, 48)

    pairs = 19
    for i in range(pairs):
        t = 0.07 + 0.9 * (i / pairs) ** 0.9
        for side in (-1, 1):
            tt = min(0.985, t + (0.012 if side > 0 else 0))
            half = frond_width(tt)
            if half < 0.012:
                continue
            sx, sy = stem_at(tt)
            # Leaflets point out and up towards the tip, curving up a little more at their ends.
            angle = math.radians(62 + 10 * tt + rng.uniform(-4, 4))
            length = half * W * SS / math.sin(angle) * rng.uniform(0.93, 1.03)
            width = length * (0.07 + 0.02 * (1 - tt))
            lobes = max(4, int(length / (W * SS) * 34))
            colour = mix(base_green, young, tt * 0.55 + rng.uniform(-0.12, 0.12))
            if tt < 0.25:
                colour = mix(colour, old, (0.25 - tt) * 1.6 * rng.uniform(0.3, 1.0))
            # The leaflet's outline: along its middle from the stem to its tip, lobed on both edges.
            steps = 40
            upper, lower, middle = [], [], []
            for k in range(steps + 1):
                u = k / steps
                bend = math.radians(10) * u * u
                a = angle + bend
                dx = math.sin(a) * side
                dy = -math.cos(a)
                along = length * u
                px = sx + dx * along
                py = sy + dy * along
                lobe = 0.72 + 0.28 * abs(math.sin(math.pi * u * lobes))
                w = width * (1 - u) ** 0.65 * (0.55 + 0.45 * math.sin(math.pi * min(1, u * 1.6 + 0.1))) * lobe
                nx, ny = -dy, dx
                upper.append((px + nx * w, py + ny * w))
                lower.append((px - nx * w, py - ny * w))
                middle.append((px, py))
            d.polygon(upper + lower[::-1], fill=colour + (255,))
            # A darker vein down the middle of each leaflet.
            vein = mix(colour, (34, 52, 18), 0.45)
            d.line(middle[: int(steps * 0.85)], fill=vein + (255,), width=max(1, int(SS * 1.6)))

    # The stem, thick at the base and thin at the tip, over the leaflets.
    stem = [stem_at(k / 120) for k in range(121)]
    for k in range(120):
        t = k / 120
        width = int(SS * (7.5 * (1 - t) ** 1.2 + 1.2))
        colour = mix((86, 92, 40), (60, 86, 30), t)
        d.line([stem[k], stem[k + 1]], fill=colour + (255,), width=width)

    small = img.resize((W, H), Image.LANCZOS)
    # Where it's see-through, carry the colours outwards, so edges don't go dark when shrunk on screen.
    alpha = small.getchannel('A')
    rgb = small.convert('RGB')
    grown = rgb
    for _ in range(6):
        grown = grown.filter(ImageFilter.MaxFilter(5))
    filled = Image.composite(rgb, Image.blend(grown, Image.new('RGB', rgb.size, base_green), 0.35), alpha.point(lambda a: 255 if a > 8 else 0))
    filled.putalpha(alpha)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    filled.save(OUT, 'WEBP', quality=88, method=6)
    print(OUT, OUT.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    draw()
