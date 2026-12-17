"""Draws the app icons. Run from anywhere: python3 tools/make_icons.py"""
from pathlib import Path

from PIL import Image, ImageDraw

BACKGROUND = (31, 58, 95)   # #1f3a5f
GRID = (226, 239, 218)      # #e2efda, the field green
DOT = (255, 183, 77)        # amber: the interpolated point
SCALE = 4                   # draw large, then shrink, for smooth edges
OUT = Path(__file__).resolve().parent.parent / "icons"


def draw(size):
    s = size * SCALE
    img = Image.new("RGB", (s, s), BACKGROUND)
    d = ImageDraw.Draw(img)
    # 2 x 2 grid kept inside the middle 56%, the safe zone for Android masks.
    lo, hi = s * 0.22, s * 0.78
    mid = (lo + hi) / 2
    width = round(s * 0.035)
    d.rounded_rectangle([lo, lo, hi, hi], radius=s * 0.04, outline=GRID, width=width)
    d.line([mid, lo, mid, hi], fill=GRID, width=width)
    d.line([lo, mid, hi, mid], fill=GRID, width=width)
    cx, cy, r = s * 0.62, s * 0.40, s * 0.075
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=DOT)
    return img.resize((size, size), Image.Resampling.LANCZOS)


OUT.mkdir(exist_ok=True)
for size in (180, 192, 512):
    draw(size).save(OUT / f"icon-{size}.png")
    print(f"icons/icon-{size}.png")
