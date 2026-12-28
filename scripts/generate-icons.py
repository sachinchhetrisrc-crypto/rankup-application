#!/usr/bin/env python3
"""
Generates PWA icons and Android launcher icons (legacy mdpi..xxxhdpi + adaptive foreground)
from the official RankUp shield logo.
"""
from pathlib import Path
from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parent.parent
LOGO = REPO / "src" / "assets" / "rankup-logo-dark.png"
ASSETS = REPO / "src" / "assets"
RES = REPO / "android" / "app" / "src" / "main" / "res"

BG_COLOR = (15, 23, 42, 255)  # Slate Navy #0F172A

def make_icon(logo_img: Image.Image, size: int, padding_ratio: float = 0.16, round_mask: bool = False, transparent_bg: bool = False) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0) if transparent_bg else BG_COLOR)
    inner = int(round(size * (1.0 - 2.0 * padding_ratio)))
    scaled = logo_img.copy()
    scaled.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    x = (size - scaled.width) // 2
    y = (size - scaled.height) // 2
    canvas.alpha_composite(scaled, (x, y))
    if round_mask:
        mask = Image.new("L", (size, size), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, size - 1, size - 1), fill=255)
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(canvas, (0, 0), mask)
        return out
    return canvas

logo = Image.open(LOGO).convert("RGBA")

# PWA icons
ASSETS.mkdir(parents=True, exist_ok=True)
make_icon(logo, 192, padding_ratio=0.14).save(ASSETS / "icon-192.png", "PNG", optimize=True)
make_icon(logo, 512, padding_ratio=0.14).save(ASSETS / "icon-512.png", "PNG", optimize=True)
make_icon(logo, 512, padding_ratio=0.22).save(ASSETS / "icon-maskable-512.png", "PNG", optimize=True)
make_icon(logo, 180, padding_ratio=0.14).convert("RGB").save(ASSETS / "apple-touch-icon.png", "PNG", optimize=True)

# Android legacy mipmap icons (Android 6.0 / API 23 – Android 7.1 / API 25)
densities = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
for folder, px in densities.items():
    out_dir = RES / folder
    out_dir.mkdir(parents=True, exist_ok=True)
    make_icon(logo, px, padding_ratio=0.12).save(out_dir / "ic_launcher.png", "PNG", optimize=True)
    make_icon(logo, px, padding_ratio=0.16, round_mask=True).save(out_dir / "ic_launcher_round.png", "PNG", optimize=True)

# Android adaptive icon foreground (Android 8.0 / API 26 – Android 16 / API 36)
# Safe zone is inner 66dp of 108dp canvas (~0.195 padding on each side)
drawable = RES / "drawable"
drawable.mkdir(parents=True, exist_ok=True)
make_icon(logo, 432, padding_ratio=0.24, transparent_bg=True).save(drawable / "ic_launcher_foreground.png", "PNG", optimize=True)

print("Generated PWA icons and Android mdpi..xxxhdpi + adaptive icons.")
