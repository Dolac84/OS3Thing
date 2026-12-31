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

Design (portrait.22)
  background  #121212  (matches weston background-color 0xff121212)
  mascot      the OS3Thing rabbit mascot from ui/index.html (#mascot-tpl),
              rim-less: flat cream #EBE8E2 fill + black ink line, no white
              keyline. Traced 103x139 body space (head, two blade ears), face
              sized from the reference sticker (slash/hook, X eye, heavier arc
              eye). Same path data as the page, scaled to 226 px wide.
  "OS3"       Power Grotesk Regular, WHITE (#FFFFFF) (portrait.22; was orange).
              Power Grotesk is served by rabbit.tech via --font-power-grotesk
              (splash/fonts/PowerGrotesk-Regular.otf).
  "Thing"     Figtree ExtraBold (variable, wght 800), rabbit.tech brand orange
              #FF4D06 (portrait.22; was Spotify green). The hex is from
              rabbit.tech's homepage markup (header class
              `bg-[#FF4D06] sm:bg-[#FF5705]`). Spotify Mix is Spotify's exclusive
              custom typeface (2024, Dinamo; "designed just for us"), not
              offered under a redistribution licence, so Figtree ExtraBold
              remains the free closest match.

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

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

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

# ---- mascot geometry: identical to ui/index.html #mascot-tpl (103x139 body
# space traced from frame 0 of rabbit_r1_playful_animated.gif), rim-less ------
EAR_L = "M 2.51 11.74 C 2.22 7.83 3.47 4.33 5.78 3.25 C 7.13 2.56 8.86 2.7 11.17 3.78 L 37.74 16.73 Q 40.82 18.36 41.78 22.67 L 53.91 58.34 C 47.36 67.34 38.51 72.23 30.62 72.05 C 26.57 71.87 24.07 70.39 21.95 68.04 Z"
EAR_R = "M 67.96 21.19 C 67.96 13.09 69.41 9.44 72.39 9.03 C 74.9 8.77 76.82 10.93 78.55 14.84 L 94.53 36.7 Q 97.8 41.02 97.8 47.49 L 97.42 89.86 Q 97.61 93.35 93.38 92.31 L 68.73 70.48 Q 67.77 69.44 67.77 67.69 Z"
HEAD = "M 57.28 57.38 L 64.69 57.21 L 99.63 89.33 Q 100.79 90.73 100.79 93.26 L 100.79 112.03 Q 100.79 118.14 94.63 122.16 L 68.16 135.25 Q 64.02 139 53.33 139 Q 42.65 139 38.51 135.25 L 12.04 122.16 Q 6.26 118.14 6.26 112.03 L 6.26 89.77 Q 6.26 84.8 10.21 82.52 Z"
# Face strokes: measured from the reference sticker face (head-box ratios in
# ui/index.html; slash/hook, X eye x2, heavier arc eye), stroke widths in the
# 103x139 body space.
FACE = [
    ("M 12.4 104.38 C 12.5 102.93 13.5 101.93 14.9 101.93 C 16.2 101.93 17 103.2 17 105.1", 4.0),
    ("M 22 112.18 L 28.6 119.43", 4.0),
    ("M 28.6 112.18 L 22 119.43", 4.0),
    ("M 39.8 115.8 C 40.4 113.81 42.8 113.17 45.4 113.17 C 47.9 113.26 50 115.08 50.2 119.07", 4.6),
]
LINE = 6.2            # black outline weight in body units (6% of mark width)
CREAM = (0xEB, 0xE8, 0xE2)   # #EBE8E2
INK = (0, 0, 0)

# ---- stock logo.dump layout (from Mira 1.3.0 logo.dump) ----------------------
LOGO_MAGIC = 0x27051956
LOGO_HDR = 0x40               # item table starts here
LOGO_ENTRY = 0x40             # 8 uint32 fields + 32-byte name
LOGO_ITEM = "bootup_spotify"


def parse_path(d):
    """Absolute M/L/Q/C/Z path -> flattened subpaths (line segments)."""
    toks = re.findall(r"[MQLCZ]|-?\d+(?:\.\d+)?", d)
    i = 0
    subs, cur, pos, cmd = [], [], (0.0, 0.0), None
    while i < len(toks):
        t = toks[i]
        if t in "MQLCZ":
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
        elif cmd == "C":
            c1 = (float(toks[i]), float(toks[i + 1]))
            c2 = (float(toks[i + 2]), float(toks[i + 3]))
            e = (float(toks[i + 4]), float(toks[i + 5]))
            i += 6
            for k in range(1, 25):
                t2 = k / 24.0
                u = 1 - t2
                a, b, cc, ddd = u ** 3, 3 * u * u * t2, 3 * u * t2 * t2, t2 ** 3
                cur.append((a * pos[0] + b * c1[0] + cc * c2[0] + ddd * e[0],
                            a * pos[1] + b * c1[1] + cc * c2[1] + ddd * e[1]))
            pos = e
        else:
            raise ValueError("unsupported path token %r" % t)
    if cur:
        subs.append(cur)
    return subs


def mascot_bounds(pad=0.0):
    xs, ys = [], []
    for d in (EAR_L, EAR_R, HEAD):
        for sub in parse_path(d):
            for x, y in sub:
                xs.append(x)
                ys.append(y)
    return min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad


def _stroke(dr, pts, width, color, closed=True):
    """Round-joined stroke: segments + a disc at every vertex (round caps/joins)."""
    r = width / 2.0
    w = max(1, int(round(width)))
    n = len(pts)
    seq = list(pts) + ([pts[0]] if closed and pts else [])
    for p, q in zip(seq, seq[1:]):
        dr.line([p, q], fill=color, width=w)
    for (px, py) in (pts if closed else seq):
        dr.ellipse((px - r, py - r, px + r, py + r), fill=color)


def draw_mascot(canvas, cx, top, width):
    """Draw the rim-less OS3Thing mascot: centred at cx, top at y=top, `width` px.

    Flat cream fill + black ink line, face strokes black; no white keyline.
    """
    x0, y0, x1, y1 = mascot_bounds(LINE / 2.0)
    s = width / (x1 - x0)
    ox = cx - (x0 + x1) / 2.0 * s
    oy = top - y0 * s
    dr = ImageDraw.Draw(canvas)

    def tx(pts):
        return [(ox + x * s, oy + y * s) for x, y in pts]

    lw = LINE * s
    # ears then head (head covers the ear bases, as on the page)
    for d in (EAR_L, EAR_R, HEAD):
        for sub in parse_path(d):
            pts = tx(sub[:-1] if sub[0] == sub[-1] else sub)
            dr.polygon(pts, fill=CREAM)
            _stroke(dr, pts, lw, INK, closed=True)
    for d, sw in FACE:
        pts = tx(parse_path(d)[0])
        _stroke(dr, pts, sw * s, INK, closed=False)
    return int(round((y1 - y0) * s))


def cap_size(path, text, target_cap, axes=None):
    """Font size whose rendered `text` height is target_cap px."""
    f = ImageFont.truetype(path, 200)
    if axes:
        f.set_variation_by_axes(axes)
    bb = f.getbbox(text)
    return int(round(target_cap * 200.0 / (bb[3] - bb[1])))


def wordmark_layout():
    """Fonts, x, baseline and widths for the wordmark, optically centred on 240.

    Glyph side bearings are not symmetric between "O" and "g", so the ink box
    is measured and shifted to centre on x=240. Shared by render() and
    render_outline() so the filled and hollow wordmarks sit pixel-identical.
    """
    pg_path = os.path.join(FONTS, "PowerGrotesk-Regular.otf")
    fig_path = os.path.join(FONTS, "Figtree[wght].ttf")
    size_pg = cap_size(pg_path, "OS3", WORD_CAP * SS)
    size_fig = cap_size(fig_path, "T", WORD_CAP * SS, axes=[800])
    fp = ImageFont.truetype(pg_path, size_pg)
    ff = ImageFont.truetype(fig_path, size_fig)
    ff.set_variation_by_axes([800])

    scratch = Image.new("RGB", (W * SS, H * SS), BG)
    sd = ImageDraw.Draw(scratch)
    w_p = sd.textlength("OS3", font=fp)
    w_f = sd.textlength("Thing", font=ff)
    gap = WORD_GAP * SS
    x = (W * SS - (w_p + gap + w_f)) / 2.0
    base = WORD_BASELINE * SS
    sd.text((x, base), "OS3", font=fp, fill=WHITE, anchor="ls")
    sd.text((x + w_p + gap, base), "Thing", font=ff, fill=ORANGE, anchor="ls")
    bb = ImageChops.difference(scratch, Image.new("RGB", (W * SS, H * SS), BG)).getbbox()
    if bb:
        x += int(round(W * SS / 2.0 - (bb[0] + bb[2]) / 2.0))
    return fp, ff, x, base, w_p, gap


# portrait.26: outline band radius at 3x (2*5 px band = ~3.3 px on the 480px page)
OUTLINE_R = 5


def _wordmark_mask(text, font, x, base):
    """Binarised glyph mask (255 inside the letter) at 3x supersampling."""
    m = Image.new("L", (W * SS, H * SS), 0)
    ImageDraw.Draw(m).text((x, base), text, font=font, fill=255, anchor="ls")
    return m.point(lambda v: 255 if v >= 128 else 0)


def _outline_band(mask, r):
    """Hollow contour: dilate by r minus erode by r (a band centred on the edge)."""
    k = 2 * r + 1
    return ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(k)),
                               mask.filter(ImageFilter.MinFilter(k)))


def render_outline():
    """Return the 480x800 RGB splash with the wordmark drawn as outline only.

    portrait.26: the page's boot splash starts on this picture (hollow letters,
    no fill) and wipes the filled wordmark (splash-bg.png) over it as boot
    proceeds. Same layout, fonts and colours as render(); only the glyph fill is
    replaced by its contour band, so the two layers register pixel for pixel.
    """
    fp, ff, x, base, w_p, gap = wordmark_layout()
    os3 = _outline_band(_wordmark_mask("OS3", fp, x, base), OUTLINE_R)
    thing = _outline_band(_wordmark_mask("Thing", ff, x + w_p + gap, base), OUTLINE_R)
    img = Image.new("RGB", (W * SS, H * SS), BG)
    img.paste(Image.new("RGB", (W * SS, H * SS), WHITE), (0, 0), os3)
    img.paste(Image.new("RGB", (W * SS, H * SS), ORANGE), (0, 0), thing)
    return img.resize((W, H), Image.LANCZOS)


def render(with_mascot=True):
    """Return the 480x800 RGB splash image.

    portrait.25: with_mascot=False renders the background + wordmark only
    (splash-wordmark-480x800.png -> ui/splash-bg.png). The page's animated boot
    splash puts the same wordmark behind its SVG rabbit, so the hand-off from
    this still bitmap to the page loses nothing but the rabbit.
    """
    img = Image.new("RGB", (W * SS, H * SS), BG)
    dr = ImageDraw.Draw(img)

    if with_mascot:
        draw_mascot(img, W * SS / 2.0, MASCOT_TOP * SS, MASCOT_W * SS)

    fp, ff, x, base, w_p, gap = wordmark_layout()
    # portrait.22: "OS3" is white, "Thing" is rabbit.tech orange #FF4D06
    # 1.3.1: static logo shows "OS3" solid white and "Thing" outline only.
    dr.text((x, base), "OS3", font=fp, fill=WHITE, anchor="ls")
    thing_out = _outline_band(_wordmark_mask("Thing", ff, x + w_p + gap, base), OUTLINE_R)
    img.paste(Image.new("RGB", (W * SS, H * SS), ORANGE), (0, 0), thing_out)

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

    # portrait.25: background + wordmark only; copied to ui/splash-bg.png for
    # the page's animated boot splash (the rabbit is drawn as SVG in the page).
    wm = render(with_mascot=False)
    wm_path = os.path.join(a.out_dir, "splash-wordmark-480x800.png")
    wm.save(wm_path, optimize=True)

    # portrait.26: the same picture with hollow (outline-only) wordmark; copied
    # to ui/splash-outline.png. The page starts on this, then wipes splash-bg.png
    # over it as the fill.
    ol = render_outline()
    ol_path = os.path.join(a.out_dir, "splash-outline-480x800.png")
    ol.save(ol_path, optimize=True)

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
