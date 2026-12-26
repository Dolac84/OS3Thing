#!/usr/bin/env python3
"""Assemble the portrait.25 boot splash preview GIF from the headless frames.

Reads tests/screenshots/boot_splash_anim/frame-00..07.png (written by
tests/run_boot_splash_preview.mjs: headless Chromium 69 at 480x800, the real
ui/ page, CSS animation frozen at 8 timestamps of the 1.4 s loop) and writes
tests/screenshots/boot_splash_anim.gif (175 ms per frame, loops forever so a
viewer sees the one-cycle animation repeat).

Run: python tests/make_boot_splash_gif.py
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FRAMES = os.path.join(HERE, "screenshots", "boot_splash_anim")
OUT = os.path.join(HERE, "screenshots", "boot_splash_anim.gif")


def main():
    names = sorted(f for f in os.listdir(FRAMES) if f.startswith("frame-") and f.endswith(".png"))
    if len(names) != 8:
        print("expected 8 frames in %s, found %d" % (FRAMES, len(names)))
        return 1
    imgs = [Image.open(os.path.join(FRAMES, n)).convert("RGB") for n in names]
    if any(im.size != (480, 800) for im in imgs):
        print("frames are not all 480x800")
        return 1
    imgs[0].save(OUT, save_all=True, append_images=imgs[1:], duration=175, loop=0, optimize=True)
    print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(imgs), "frames @ 480x800, 175 ms/frame, loop=0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
