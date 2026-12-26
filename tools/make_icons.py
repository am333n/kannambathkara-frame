#!/usr/bin/env python3
"""Builds the favicon / app icon set from the mosque illustration.

Source: assets/masjid-illustration.png (740 x 747 RGBA upload)
Run with: python3 tools/make_icons.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SOURCE = ASSETS / "masjid-illustration.png"


def square_master(image: Image.Image) -> Image.Image:
    """Centre-crop the slightly tall upload to a square, keeping the full artwork."""
    w, h = image.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return image.crop((left, top, left + side, top + side)).convert("RGBA")


def resized(image: Image.Image, size: int) -> Image.Image:
    return image.resize((size, size), Image.LANCZOS)


def full_bleed(master: Image.Image, size: int, zoom: float = 1.1) -> Image.Image:
    """Scale up slightly so the rounded transparent corners fall outside the square."""
    side = int(round(master.width * zoom))
    enlarged = master.resize((side, side), Image.LANCZOS)
    left = (side - master.width) // 2
    # Use the scaled master's centre region, sized to its original square, then resize.
    cropped = enlarged.crop((left, left, left + master.width, left + master.height))
    return cropped.resize((size, size), Image.LANCZOS)


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    master = square_master(source)
    master.save(ASSETS / "masjid-emblem.png", optimize=True)

    # Standard favicons.
    for size in (16, 32, 48):
        resized(master, size).save(ASSETS / f"favicon-{size}x{size}.png", optimize=True)

    # Multi-resolution favicon.ico for browsers, tabs and bookmarks.
    ico_base = resized(master, 256)
    ico_base.save(ROOT / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

    # PWA / touch icons.
    resized(master, 192).save(ASSETS / "icon-192.png", optimize=True)
    resized(master, 512).save(ASSETS / "icon-512.png", optimize=True)

    # iOS masks the corners itself, so use an opaque edge-to-edge square.
    apple = full_bleed(master, 180)
    background = Image.new("RGBA", apple.size, "#dce9ee")
    background.alpha_composite(apple)
    background.convert("RGB").save(ASSETS / "apple-touch-icon.png", optimize=True)

    # Maskable icon: keep the artwork inside the safe circle on a matching backdrop.
    maskable = Image.new("RGBA", (512, 512), "#dce9ee")
    inner = resized(master, 400)
    maskable.alpha_composite(inner, ((512 - 400) // 2, (512 - 400) // 2))
    maskable.convert("RGB").save(ASSETS / "icon-maskable-512.png", optimize=True)

    # Remove the old placeholder favicon if it is still around.
    legacy = ASSETS / "favicon.svg"
    if legacy.exists():
        legacy.unlink()

    for name in (
        "favicon-16x16.png", "favicon-32x32.png", "favicon-48x48.png",
        "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png",
    ):
        path = ASSETS / name
        print(f"{name}: {path.stat().st_size / 1024:.1f} KB")
    print(f"favicon.ico: {(ROOT / 'favicon.ico').stat().st_size / 1024:.1f} KB")
    print(f"masjid-emblem.png: {(ASSETS / 'masjid-emblem.png').stat().st_size / 1024:.1f} KB")

    # Sanity-check the apple icon corners are opaque.
    check = Image.open(ASSETS / "apple-touch-icon.png")
    print("apple corners:", [check.getpixel(p) for p in ((0, 0), (179, 0), (0, 179), (179, 179))])


if __name__ == "__main__":
    main()
