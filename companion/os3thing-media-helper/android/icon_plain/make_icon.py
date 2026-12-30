#!/usr/bin/env python
"""Generate the OS3Thing Media Helper launcher icon (plain, no logo).

Warm dark tile (#1E1B18) with three flat orange (#FF4D06) equaliser bars.
No mascot art and no external source SVG: the geometry lives here.
Outputs:
  res/drawable/ic_launcher_foreground.xml   adaptive foreground (108dp)
  res/values/ic_launcher_background.xml     adaptive background colour
  res/mipmap-anydpi-v26/ic_launcher*.xml    adaptive icon descriptors
  res/mipmap-<dpi>/ic_launcher*.png         legacy PNGs (square + round)
  icon_plain/out/preview_512.png            512x512 preview

Run with any Python that has Pillow.
"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
RES = os.path.join(ANDROID, "app", "src", "main", "res")
OUT = os.path.join(HERE, "out")

BG = "#1E1B18"
ACCENT = "#FF4D06"

# Bars in the 108dp adaptive viewport: (x, y, width, height).
BARS = [
    (33, 42, 10, 24),
    (49, 34, 10, 40),
    (65, 46, 10, 16),
]


def foreground_xml():
    paths = "\n".join(
        f'    <path android:pathData="M {x},{y} h {w} v {h} h {-w} Z" '
        f'android:fillColor="{ACCENT}"/>'
        for x, y, w, h in BARS)
    return f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
{paths}
</vector>
'''


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)


def render_master(size=1024):
    """Background tile with the accent bars, drawn at 108dp scale."""
    img = Image.new("RGB", (size, size), BG)
    draw = ImageDraw.Draw(img)
    k = size / 108.0
    for x, y, w, h in BARS:
        draw.rectangle((x * k, y * k, (x + w) * k - 1, (y + h) * k - 1), fill=ACCENT)
    return img


def masked(img, shape):
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    if shape == "circle":
        draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    else:  # rounded square, Android legacy style
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=int(size * 0.22), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main():
    # 1. Adaptive icon resources.
    write(os.path.join(RES, "drawable", "ic_launcher_foreground.xml"), foreground_xml())
    write(os.path.join(RES, "values", "ic_launcher_background.xml"),
          '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
          f'    <color name="ic_launcher_background">{BG}</color>\n</resources>\n')
    adaptive = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
'''
    write(os.path.join(RES, "mipmap-anydpi-v26", "ic_launcher.xml"), adaptive)
    write(os.path.join(RES, "mipmap-anydpi-v26", "ic_launcher_round.xml"), adaptive)

    # 2. Legacy PNGs.
    master = render_master(1024)
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for dpi, px in densities.items():
        small = master.resize((px, px), Image.LANCZOS)
        d = os.path.join(RES, f"mipmap-{dpi}")
        os.makedirs(d, exist_ok=True)
        masked(small, "square").save(os.path.join(d, "ic_launcher.png"))
        masked(small, "circle").save(os.path.join(d, "ic_launcher_round.png"))

    # 3. Preview.
    os.makedirs(OUT, exist_ok=True)
    masked(master.resize((512, 512), Image.LANCZOS), "square").save(
        os.path.join(OUT, "preview_512.png"))
    print("done")


if __name__ == "__main__":
    main()
