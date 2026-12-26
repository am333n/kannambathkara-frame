#!/usr/bin/env python3
"""Turns assets/frame-source.png into the transparent-window web frame.

The supplied frame artwork has a flat checkerboard painted where the visitor's
photo should appear. This script removes that checkerboard (alpha 0), keeps the
mosque, person, banner, lanterns, borders and text intact, and writes:
  - assets/frame.png   (lossless RGBA fallback)
  - assets/frame.webp  (small, high-quality alpha version used by the site)

Only Pillow is required. Re-run after replacing assets/frame-source.png:
    python3 tools/build_frame.py
"""
from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SOURCE = ASSETS / "frame-source.png"

# Generous search box that contains the whole checkerboard opening.
SEARCH = (20, 120, 1104, 1352)
SEED = (500, 400)


def is_checker(px, x: int, y: int) -> bool:
    r, g, b = px[x, y]
    return (max(r, g, b) - min(r, g, b)) <= 14 and 158 <= (r + g + b) / 3 <= 246


def main() -> None:
    image = Image.open(SOURCE).convert("RGB")
    width, height = image.size
    px = image.load()
    sx0, sy0, sx1, sy1 = SEARCH

    # 1. Flood-fill the connected checkerboard area from the middle of the opening.
    hole = bytearray(width * height)
    start = SEED[1] * width + SEED[0]
    hole[start] = 1
    queue = deque([start])
    min_x = max_x = SEED[0]
    min_y = max_y = SEED[1]

    while queue:
        idx = queue.popleft()
        y, x = divmod(idx, width)
        if x < min_x: min_x = x
        if x > max_x: max_x = x
        if y < min_y: min_y = y
        if y > max_y: max_y = y
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if sx0 <= nx < sx1 and sy0 <= ny < sy1:
                j = ny * width + nx
                if not hole[j] and is_checker(px, nx, ny):
                    hole[j] = 1
                    queue.append(j)

    hole_before = sum(hole)

    # 2. Clean tiny opaque islands inside the opening (JPEG/compression specks).
    opaque = bytearray(width * height)
    for y in range(min_y, max_y + 1):
        base = y * width
        for x in range(min_x, max_x + 1):
            if not hole[base + x]:
                opaque[base + x] = 1

    seen = bytearray(width * height)
    removed = 0
    for y in range(min_y, max_y + 1):
        base = y * width
        for x in range(min_x, max_x + 1):
            idx = base + x
            if opaque[idx] and not seen[idx]:
                queue = deque([idx])
                seen[idx] = 1
                cells = []
                neutral = 0
                while queue:
                    i = queue.popleft()
                    cells.append(i)
                    iy, ix = divmod(i, width)
                    r, g, b = px[ix, iy]
                    if (max(r, g, b) - min(r, g, b)) <= 24 and 140 <= (r + g + b) / 3 <= 252:
                        neutral += 1
                    for nx, ny in ((ix - 1, iy), (ix + 1, iy), (ix, iy - 1), (ix, iy + 1)):
                        if min_x <= nx <= max_x and min_y <= ny <= max_y:
                            j = ny * width + nx
                            if opaque[j] and not seen[j]:
                                seen[j] = 1
                                queue.append(j)
                count = len(cells)
                if count <= 20 or (count <= 60 and neutral / count >= 0.7):
                    for i in cells:
                        hole[i] = 1
                    removed += count

    # 3. Build the transparent RGBA frame.
    rgba = image.convert("RGBA")
    alpha = Image.new("L", (width, height), 255)
    alpha_px = alpha.load()
    for y in range(min_y, max_y + 1):
        base = y * width
        for x in range(min_x, max_x + 1):
            if hole[base + x]:
                alpha_px[x, y] = 0
    rgba.putalpha(alpha)

    png_path = ASSETS / "frame.png"
    webp_path = ASSETS / "frame.webp"
    rgba.save(png_path, optimize=True)
    rgba.save(webp_path, "WEBP", quality=95, method=6)

    # The visible opening bounds are useful when setting photoRect in config.json.
    print(f"Frame: {width} x {height}")
    print(f"Checkerboard pixels made transparent: {sum(hole)} (was {hole_before}; cleaned {removed} specks)")
    print(f"Visible opening bounds: x={min_x}, y={min_y}, width={max_x - min_x + 1}, height={max_y - min_y + 1}")
    print(f"Wrote {png_path.name} ({png_path.stat().st_size / 1024:.0f} KB)")
    print(f"Wrote {webp_path.name} ({webp_path.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
