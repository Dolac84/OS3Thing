#!/usr/bin/env python3
"""Assemble the portrait.27 boot splash fill -> stamp -> burst GIF.

Reads tests/screenshots/boot_splash_fill/frame-00..13.png (written by
tests/run_boot_splash_preview.mjs: headless Chromium 69 at 480x800, the real
ui/ page, CSS animations frozen at 14 timestamps of the 1.70 s timeline:
wordmark fill 0..1250 ms, stamp and burst 1300..1700 ms) and writes
tests/screenshots/boot_splash_fill.gif with one frame duration per timestamp
gap, so the GIF plays at real time (fill -> hit -> stamp -> burst -> settle).

Run: python tests/make_boot_splash_gif.py
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FRAMES = os.path.join(HERE, "screenshots", "boot_splash_fill")
OUT = os.path.join(HERE, "screenshots", "boot_splash_fill.gif")

# must match TIMES in tests/run_boot_splash_preview.mjs
FRAME_TIMES = [0, 250, 500, 750, 1000, 1200, 1250, 1300, 1340, 1370, 1410, 1470, 1560, 1700]
LAST_HOLD_MS = 260


def main():
    names = sorted(f for f in os.listdir(FRAMES) if f.startswith("frame-") and f.endswith(".png"))
    if len(names) != len(FRAME_TIMES):
        print("expected %d frames in %s, found %d" % (len(FRAME_TIMES), FRAMES, len(names)))
        return 1
    imgs = [Image.open(os.path.join(FRAMES, n)).convert("RGB") for n in names]
    if any(im.size != (480, 800) for im in imgs):
        print("frames are not all 480x800")
        return 1
    # each frame stays up until the next timestamp (frame 13 holds a little
    # longer so the settled pose reads before the loop restarts)
    durations = [FRAME_TIMES[i + 1] - FRAME_TIMES[i] for i in range(len(FRAME_TIMES) - 1)]
    durations.append(LAST_HOLD_MS)
    imgs[0].save(OUT, save_all=True, append_images=imgs[1:], duration=durations, loop=0, optimize=True)
    print("wrote", OUT, os.path.getsize(OUT), "bytes,", len(imgs), "frames @ 480x800,",
          "durations ms", durations, "loop=0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
