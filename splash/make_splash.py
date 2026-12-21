#!/usr/bin/env python3
"""Render the OS3Thing portrait boot splash (480x800) and the U-Boot logo BMP.

The Car Thing portrait build shows this in two places on the way up:
  * U-Boot draws the `bootup_spotify` picture of the `logo` partition
    (a 480x800 16-bit RGB565 BMP, shown 1:1 on the panel scan);
  * weston draws /etc/weston/background.png (480x800, background-type=scale)
    until Chromium paints the dashboard.

This script produces both from one drawing:
  splash-480x800.png         24-bit RGB PNG  -> overlay/etc/weston/background.png
  bootup_spotify.bmp         16-bit RGB565 BMP (stock header layout) -> the
                             `bootup_spotify` payload of logo.dump

Design
  background  #121212  (matches weston background-color 0xff121212)
  mascot      the rabbit.tech mark redrawn in ui/index.html (white block head,
              two blade ears, slash + X eye + arc eye cut in the background),
              same path data, scaled to 226 px wide
  "OS3"       Power Grotesk Regular in rabbit.tech's brand orange #FF4D06.
              The hex is taken from rabbit.tech's own homepage markup
              (header class `bg-[#FF4D06] sm:bg-[#FF5705]`; the site's button
              underline is #FF4D06 too). 480 px wide is below Tailwind's `sm`
              (640 px), so #FF4D06 is the base/brand orange used here.
              Power Grotesk is served by rabbit.tech via --font-power-grotesk
              (splash/fonts/PowerGrotesk-Regular.otf).
  "Thing"     Figtree ExtraBold (variable, wght 800), Spotify green #1DB954.
              Spotify Mix is Spotify's exclusive custom typeface (2024, Dinamo;
              "designed just for us"), not offered under a redistribution
              licence, so it is not bundled; Figtree ExtraBold remains the free
              closest match.

Everything is drawn at 3x and downsampled with LANCZOS; output is deterministic
(same inputs -> same bytes).

Fonts (splash/fonts/):
  PowerGrotesk-Regular.otf  fetched from rabbit.tech/_next/static/media/
                            (rendered only; not shipped in the image)
  Figtree[wght].ttf         Google Fonts, SIL OFL 1.1

Run:  python splash\\make_splash.py [--out-dir DIR]
"""
import argparse
import math
import os
import re
import struct
import sys
import zlib

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "fonts")

W, H = 480, 800
SS = 3                        # supersampling factor
BG = (0x12, 0x12, 0x12)       # #121212
WHITE = (255, 255, 255)
ORANGE = (0xFF, 0x4D, 0x06)   # rabbit.tech brand orange (site header bg-[#FF4D06])
GREEN = (0x1D, 0xB9, 0x54)    # Spotify green
NIGHT = (0x12, 0x19, 0x40)    # (unused here; face cut-outs are BG)

# ---- layout ------------------------------------------------------------------
MASCOT_W = 226
MASCOT_TOP = 180
WORD_CAP = 58                 # cap height in px, same for both halves
WORD_BASELINE = 595
WORD_GAP = 4

# ---- mascot geometry: identical to ui/index.html #bunny-svg (1080 quad) ------
EAR_L = "M302 240 Q300 218 322 214 L352 218 L556 436 Q550 458 522 464 L452 472 L392 448 Z"
EAR_R = "M622 258 Q620 232 650 240 L767 368 L767 586 Q768 604 784 613 L784 630 L640 512 L622 500 Z"
HEAD = "M318 628 Q318 604 342 598 L627 487 L784 612 L784 728 Q784 744 772 754 L596 858 Q556 880 512 862 L352 792 Q336 784 326 770 L318 756 Z"
# Face strokes scaled 0.8 about each stroke's own centre (same on the page):
# eyes (X + arc) and the left slash/plus sit a bit smaller on the face.
FACE = [
    ("M317.8 641 Q338.6 660.2 348.2 697", 10.4),
    ("M399.7 712.8 L421.3 783.2", 12.0),
    ("M368.1 727.3 L432.9 769.7", 12.0),
    ("M464.8 766.6 Q516 707.4 567.2 763.4", 18.4),
]

# ---- stock logo.dump layout (from Mira 1.3.0 logo.dump) ----------------------
LOGO_MAGIC = 0x27051956
LOGO_HDR = 0x40               # item table starts here
LOGO_ENTRY = 0x40             # 8 uint32 fields + 32-byte name
LOGO_ITEM = "bootup_spotify"


def parse_path(d):
    """Absolute M/Q/L/Z path (all the mascot uses) -> flattened subpaths."""
    toks = re.findall(r"[MQLZ]|-?\d+(?:\.\d+)?", d)
    i = 0
    subs, cur, pos, cmd = [], [], (0.0, 0.0), None
    while i < len(toks):
        t = toks[i]
        if t in "MQLZ":
            cmd = t
            i += 1
            if cmd == "Z":
                if cur:
                    cur.append(cur[0])
                    subs.append(cur)
                    cur = []
                continue
        if cmd == "M":
            if cur:
                subs.append(cur)
                cur = []
            pos = (float(toks[i]), float(toks[i + 1]))
            i += 2
            cur.append(pos)
            cmd = "L"
        elif cmd == "L":
            pos = (float(toks[i]), float(toks[i + 1]))
            i += 2
            cur.append(pos)
        elif cmd == "Q":
            c = (float(toks[i]), float(toks[i + 1]))
            e = (float(toks[i + 2]), float(toks[i + 3]))
            i += 4
            for k in range(1, 25):
                t2 = k / 24.0
                a, b, cc = (1 - t2) ** 2, 2 * (1 - t2) * t2, t2 ** 2
                cur.append((a * pos[0] + b * c[0] + cc * e[0],
                            a * pos[1] + b * c[1] + cc * e[1]))
            pos = e
        else:
            raise ValueError("unsupported path token %r" % t)
    if cur:
        subs.append(cur)
    return subs


def mascot_bounds():
    xs, ys = [], []
    for d in (EAR_L, EAR_R, HEAD):
        for sub in parse_path(d):
            for x, y in sub:
                xs.append(x)
                ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


def draw_mascot(canvas, cx, top, width, face_color):
    """Draw the rabbit.tech mark: centred at cx, top edge at y=top, `width` px."""
    x0, y0, x1, y1 = mascot_bounds()
    s = width / (x1 - x0)
    ox = cx - (x0 + x1) / 2.0 * s
    oy = top - y0 * s
    dr = ImageDraw.Draw(canvas)

    def tx(pts):
        return [(ox + x * s, oy + y * s) for x, y in pts]

    for d in (EAR_L, EAR_R, HEAD):
        for sub in parse_path(d):
            dr.polygon(tx(sub), fill=WHITE)
    for d, sw in FACE:
        pts = tx(parse_path(d)[0])
        r = sw * s / 2.0
        # round-capped stroke: a disc every <=1 px along the centreline
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            n = max(1, int(math.ceil(math.hypot(bx - ax, by - ay))))
            for k in range(n + 1):
                t = k / float(n)
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                dr.ellipse((px - r, py - r, px + r, py + r), fill=face_color)
    return int(round((y1 - y0) * s))


def cap_size(path, text, target_cap, axes=None):
    """Font size whose rendered `text` height is target_cap px."""
    f = ImageFont.truetype(path, 200)
    if axes:
        f.set_variation_by_axes(axes)
    bb = f.getbbox(text)
    return int(round(target_cap * 200.0 / (bb[3] - bb[1])))


def render():
    """Return the 480x800 RGB splash image."""
    img = Image.new("RGB", (W * SS, H * SS), BG)
    dr = ImageDraw.Draw(img)

    draw_mascot(img, W * SS / 2.0, MASCOT_TOP * SS, MASCOT_W * SS, BG)

    pg_path = os.path.join(FONTS, "PowerGrotesk-Regular.otf")
    fig_path = os.path.join(FONTS, "Figtree[wght].ttf")
    size_pg = cap_size(pg_path, "OS3", WORD_CAP * SS)
    size_fig = cap_size(fig_path, "T", WORD_CAP * SS, axes=[800])
    fp = ImageFont.truetype(pg_path, size_pg)
    ff = ImageFont.truetype(fig_path, size_fig)
    ff.set_variation_by_axes([800])

    w_p = dr.textlength("OS3", font=fp)
    w_f = dr.textlength("Thing", font=ff)
    gap = WORD_GAP * SS
    total = w_p + gap + w_f
    x = (W * SS - total) / 2.0
    base = WORD_BASELINE * SS
    dr.text((x, base), "OS3", font=fp, fill=ORANGE, anchor="ls")
    dr.text((x + w_p + gap, base), "Thing", font=ff, fill=GREEN, anchor="ls")

    return img.resize((W, H), Image.LANCZOS)


def to_rgb565_bmp(rgb_img, header):
    """Pack a 480x800 RGB image into the stock RGB565 BMP layout (bottom-up).

    `header` is the first 138 bytes of the stock bootup_spotify BMP
    (BITMAPV5HEADER, 480x800, 16 bpp, BI_BITFIELDS, masks 0xF800/0x07E0/0x001F);
    the pixel data follows unchanged in size (480*800*2 = 768000 bytes).
    """
    w, h = rgb_img.size
    px = rgb_img.load()
    rows = []
    for y in range(h - 1, -1, -1):
        row = bytearray(w * 2)
        for x in range(w):
            r, g, b = px[x, y]
            v = ((r * 31 + 127) // 255) << 11 | ((g * 63 + 127) // 255) << 5 | ((b * 31 + 127) // 255)
            row[x * 2] = v & 0xFF
            row[x * 2 + 1] = v >> 8
        rows.append(bytes(row))
    data = b"".join(rows)
    bmp = header + data
    assert len(bmp) == struct.unpack_from("<I", header, 2)[0] == 768138
    return bmp


def patch_logo_dump(stock, bmp, name=LOGO_ITEM):
    """Return a copy of the stock logo.dump with one picture's BMP replaced.

    Item table: two 0x40-byte entries at 0x40 and 0x80; each is 8 little-endian
    uint32 fields + a 32-byte name:
      [0] magic 0x27051956  [2] payload size  [3] payload offset
      [5] 0x80              [6] CRC-32 of the BMP payload  [7] 0x800 / 0x801
    """
    out = bytearray(stock)
    entry_base = None
    for i in range(struct.unpack_from("<I", stock, 0x14)[0]):
        b = LOGO_HDR + i * LOGO_ENTRY
        nm = stock[b + 0x20:b + 0x40].split(b"\0", 1)[0].decode()
        if nm == name:
            entry_base = b
            break
    if entry_base is None:
        raise SystemExit("logo.dump has no %s item" % name)
    _, _, size, offset, _, flag5, crc_old, flag7 = struct.unpack_from("<8I", stock, entry_base)
    if len(bmp) != size:
        raise SystemExit("BMP size %d != logo.dump item size %d" % (len(bmp), size))
    out[offset:offset + size] = bmp
    struct.pack_into("<I", out, entry_base + 0x18, zlib.crc32(bmp) & 0xFFFFFFFF)
    return bytes(out), crc_old


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out-dir", default=HERE)
    ap.add_argument("--stock-logo-dump", default=None,
                    help="stock Mira 1.3.0 logo.dump (default: cached release zip)")
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)

    rgb = render()
    png_path = os.path.join(a.out_dir, "splash-480x800.png")
    rgb.save(png_path, optimize=True)

    # stock BMP header (first 138 bytes) from Mira 1.3.0's logo.dump
    stock_dump = None
    if a.stock_logo_dump and os.path.isfile(a.stock_logo_dump):
        stock_dump = open(a.stock_logo_dump, "rb").read()
    else:
        import zipfile
        zpath = os.path.join(os.path.dirname(HERE), "cache", "mira_firmware_v1.3.0.zip")
        with zipfile.ZipFile(zpath) as zf:
            stock_dump = zf.read("logo.dump")
    # locate bootup_spotify
    eb = None
    for i in range(struct.unpack_from("<I", stock_dump, 0x14)[0]):
        b = LOGO_HDR + i * LOGO_ENTRY
        if stock_dump[b + 0x20:b + 0x40].split(b"\0", 1)[0] == LOGO_ITEM.encode():
            eb = b
            break
    size, offset = struct.unpack_from("<II", stock_dump, eb + 8)
    header = stock_dump[offset:offset + 138]
    bmp = to_rgb565_bmp(rgb, header)
    bmp_path = os.path.join(a.out_dir, "bootup_spotify.bmp")
    with open(bmp_path, "wb") as fh:
        fh.write(bmp)
    patched, crc_old = patch_logo_dump(stock_dump, bmp)
    logo_path = os.path.join(a.out_dir, "logo.dump")
    with open(logo_path, "wb") as fh:
        fh.write(patched)

    print("wrote", png_path, os.path.getsize(png_path), "bytes")
    print("wrote", bmp_path, len(bmp), "bytes (RGB565, CRC %08x -> %08x)" % (
        crc_old, zlib.crc32(bmp) & 0xFFFFFFFF))
    print("wrote", logo_path, len(patched), "bytes")


if __name__ == "__main__":
    sys.exit(main())
