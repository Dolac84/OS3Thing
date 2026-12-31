#!/usr/bin/env python3
"""Headless checks for the OS3Thing portrait splash assets.

Proves, without a device, that the two splash pictures are 480x800 and not
squished, and that the patched logo.dump is a valid Amlogic logo partition:

  * splash/splash-480x800.png is a 480x800 RGB PNG (weston background);
  * splash/bootup_spotify.bmp is a 480x800 16-bit RGB565 BMP whose pixels match
    the PNG after quantisation (mean/max abs difference);
  * the mascot's pixel bounding box has the same width:height ratio as the
    vector mark (0.768, portrait.22 traced rim-less mascot) -> no squish; it is
    centred on x=240;
  * the wordmark is horizontally centred and has >= 30 px side margins;
  * splash/logo.dump is byte-identical to stock except item 0 (bootup_spotify):
    same layout/sizes/offsets, CRC-32 matches the payload, burn_mode untouched;
  * compares against the cached stock logo.dump when available.

Writes splash/splash_check.json (and prints a summary).
Run:  python splash\\check_splash.py
"""
import hashlib
import json
import os
import struct
import sys
import zlib

from PIL import Image, ImageChops, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
BASE_ZIP = os.path.join(PROJECT, "cache", "mira_firmware_v1.3.0.zip")

# vector mascot bounds from ui/index.html #mascot-tpl paths + the 6.2-unit ink
# line (x0,y0,x1,y1 in the 103x139 body space; portrait.29 canonical-proportion
# mark: aspect 0.74, ears top 40%). The pixel bbox below measures the cream
# fill, so the expected ratio uses the bounds inset by the ink line.
VECTOR_BOUNDS = (-0.59, -0.54, 103.89, 142.1)
VECTOR_LINE = 6.2


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read_stock_logo():
    argv = sys.argv[1] if len(sys.argv) > 1 else None
    if argv and os.path.isfile(argv):
        return open(argv, "rb").read()
    if os.path.isfile(BASE_ZIP):
        import zipfile
        with zipfile.ZipFile(BASE_ZIP) as zf:
            return zf.read("logo.dump")
    return None


def main():
    results = []

    def check(name, ok, detail=""):
        results.append({"name": name, "ok": bool(ok), "detail": detail})
        print("[%s] %s%s" % ("PASS" if ok else "FAIL", name, (" - " + detail) if detail else ""))

    png_path = os.path.join(HERE, "splash-480x800.png")
    bmp_path = os.path.join(HERE, "bootup_spotify.bmp")
    logo_path = os.path.join(HERE, "logo.dump")

    png = Image.open(png_path).convert("RGB")
    check("splash PNG is 480x800 (portrait 3:5)", png.size == (480, 800), str(png.size))
    check("splash PNG is opaque RGB, dark background #121212",
          png.getpixel((0, 0)) == (0x12, 0x12, 0x12) and png.getpixel((479, 799)) == (0x12, 0x12, 0x12),
          "corner %s" % (png.getpixel((0, 0)),))

    bmp_blob = open(bmp_path, "rb").read()
    check("bootup_spotify.bmp is the stock 480x800 RGB565 BMP size",
          len(bmp_blob) == 768138 and bmp_blob[:2] == b"BM"
          and struct.unpack_from("<I", bmp_blob, 2)[0] == 768138
          and struct.unpack_from("<i", bmp_blob, 18)[0] == 480
          and struct.unpack_from("<i", bmp_blob, 22)[0] == 800
          and struct.unpack_from("<H", bmp_blob, 28)[0] == 16
          and struct.unpack_from("<I", bmp_blob, 30)[0] == 3
          and struct.unpack_from("<3I", bmp_blob, 54) == (0xF800, 0x07E0, 0x001F),
          "w=%d h=%d bpp=%d masks=%s" % (
              struct.unpack_from("<i", bmp_blob, 18)[0], struct.unpack_from("<i", bmp_blob, 22)[0],
              struct.unpack_from("<H", bmp_blob, 28)[0],
              [hex(x) for x in struct.unpack_from("<3I", bmp_blob, 54)]))

    bmp = Image.open(bmp_path).convert("RGB")
    check("decoded BMP is 480x800", bmp.size == (480, 800), str(bmp.size))
    diffs = [abs(a - b) for pa, pb in zip(png.getdata(), bmp.getdata()) for a, b in zip(pa, pb)]
    mean_d = sum(diffs) / float(len(diffs))
    max_d = max(diffs)
    check("BMP pixels match the PNG render after RGB565 quantisation (mean<=2.5, max<=8)",
          mean_d <= 2.5 and max_d <= 8, "mean %.3f, max %d" % (mean_d, max_d))

    # something is drawn: background is not the whole frame
    nonbg = [(x, y) for y in range(0, 800, 2) for x in range(0, 480, 2)
             if png.getpixel((x, y)) != (0x12, 0x12, 0x12)]
    check("splash is not blank", len(nonbg) > 2000, "%d sampled non-bg px" % len(nonbg))

    # mascot bbox: near-white pixels in the upper half
    px = png.load()
    xs, ys = [], []
    for y in range(0, 500):
        for x in range(480):
            r, g, b = px[x, y]
            if r > 200 and g > 200 and b > 200:
                xs.append(x)
                ys.append(y)
    mw, mh = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
    vr = ((VECTOR_BOUNDS[2] - VECTOR_BOUNDS[0] - VECTOR_LINE) /
          float(VECTOR_BOUNDS[3] - VECTOR_BOUNDS[1] - VECTOR_LINE))
    got = mw / float(mh)
    check("mascot aspect ratio matches the vector mark (no horizontal squish)",
          abs(got - vr) / vr < 0.02, "pixel %dx%d = %.3f vs vector %.3f" % (mw, mh, got, vr))
    mcx = (min(xs) + max(xs)) / 2.0
    check("mascot is horizontally centred", abs(mcx - 240) <= 1.5, "centre x=%.1f" % mcx)

    # wordmark (portrait.22): white "OS3" then rabbit-orange "Thing" below the mascot
    wxs, oxs, wys = [], [], []
    for y in range(500, 700):
        for x in range(480):
            r, g, b = px[x, y]
            if r > 200 and g > 200 and b > 200 and max(r, g, b) - min(r, g, b) <= 16:
                wxs.append(x)
                wys.append(y)
            elif r > 200 and g > 40 and g < 150 and b < 90 and r > g + 80:
                oxs.append(x)
                wys.append(y)
    left, right = min(wxs + oxs), max(wxs + oxs)
    check("wordmark has >= 30 px side margins and is centred",
          left >= 30 and 479 - right >= 30 and abs((left + right) / 2.0 - 240) <= 1.5,
          "x %d..%d (centre %.1f)" % (left, right, (left + right) / 2.0))
    check("wordmark reads white 'OS3' then orange 'Thing' left to right",
          max(wxs) < min(oxs) and abs(max(wxs) - min(oxs)) <= 12,
          "white ends x=%d, orange starts x=%d" % (max(wxs), min(oxs)))
    # "OS3" is white #FFFFFF
    wsamples = [px[x, y] for y in range(530, 640) for x in range(480)
                if px[x, y][0] > 235 and px[x, y][1] > 235 and px[x, y][2] > 235]
    wavg = tuple(sum(c[i] for c in wsamples) // len(wsamples) for i in range(3))
    check("'OS3' is white #FFFFFF",
          all(abs(a - b) <= 8 for a, b in zip(wavg, (255, 255, 255))),
          "avg %s" % (wavg,))
    # "Thing" orange close to rabbit.tech brand orange #FF4D06
    osamples = [px[x, y] for y in range(530, 640) for x in range(480)
                if px[x, y][0] > 200 and px[x, y][0] > px[x, y][1] + 80
                and px[x, y][2] < 90]
    oavg = tuple(sum(c[i] for c in osamples) // len(osamples) for i in range(3))
    check("'Thing' orange is rabbit.tech brand orange #FF4D06",
          all(abs(a - b) <= 12 for a, b in zip(oavg, (0xFF, 0x4D, 0x06))),
          "avg %s" % (oavg,))

    # ---- portrait.25: wordmark-only picture for the page's animated splash ----
    wm_path = os.path.join(HERE, "splash-wordmark-480x800.png")
    ui_bg = os.path.join(PROJECT, "ui", "splash-bg.png")
    wm = Image.open(wm_path).convert("RGB")
    check("wordmark-only PNG is 480x800 and flat #121212 where the rabbit was",
          wm.size == (480, 800) and all(wm.getpixel((x, y)) == (0x12, 0x12, 0x12)
                                        for y in range(160, 500, 8) for x in range(60, 420, 8)),
          str(wm.size))
    check("wordmark-only PNG matches the full splash below y=500 (identical wordmark)",
          all(wm.getpixel((x, y)) == px[x, y] for y in range(500, 800) for x in range(480)))
    check("ui/splash-bg.png == splash/splash-wordmark-480x800.png",
          os.path.isfile(ui_bg) and sha(open(ui_bg, "rb").read()) == sha(open(wm_path, "rb").read()))

    # ---- portrait.26: hollow wordmark for the fill start state ----
    ol_path = os.path.join(HERE, "splash-outline-480x800.png")
    ui_ol = os.path.join(PROJECT, "ui", "splash-outline.png")
    ol = Image.open(ol_path).convert("RGB")
    check("outline PNG is 480x800 on #121212",
          ol.size == (480, 800) and ol.getpixel((0, 0)) == (0x12, 0x12, 0x12)
          and ol.getpixel((479, 799)) == (0x12, 0x12, 0x12))
    check("ui/splash-outline.png == splash/splash-outline-480x800.png",
          os.path.isfile(ui_ol) and sha(open(ui_ol, "rb").read()) == sha(open(ol_path, "rb").read()))

    def _mask(im, white_only=False):
        m = Image.new("L", (480, 800), 0)
        p, q = im.load(), m.load()
        for yy in range(480, 720):
            for xx in range(480):
                v = p[xx, yy]
                if white_only:
                    if min(v) > 200 and max(v) - min(v) <= 16:
                        q[xx, yy] = 255
                elif v != (0x12, 0x12, 0x12):
                    q[xx, yy] = 255
        return m

    fill_mask, ol_mask = _mask(wm, white_only=True), _mask(ol)
    ol_n = sum(1 for v in ol_mask.getdata() if v)
    olpx = ol.load()
    # hollow: glyph interiors (fill eroded 2 px) must be mostly background in the
    # outline image; only the stroke band may carry ink there
    inner = fill_mask.filter(ImageFilter.MinFilter(5))
    inner_n = sum(1 for v in inner.getdata() if v)
    dark_in = sum(1 for yy in range(480, 720) for xx in range(480)
                  if inner.getpixel((xx, yy)) and max(olpx[xx, yy]) < 45)
    check("outline letters are hollow (glyph interiors left at #121212)",
          ol_n > 5000 and dark_in > inner_n * 0.25,
          "%d/%d interior px still background, outline %d px" % (dark_in, inner_n, ol_n))
    # the outline sits on the filled wordmark's contour: dilating the outline by
    # 4 px must cover the contour band of the fill
    contour = ImageChops.subtract(fill_mask, fill_mask.filter(ImageFilter.MinFilter(13)))
    covered = ImageChops.multiply(contour, ol_mask.filter(ImageFilter.MaxFilter(9)))
    contour_n = sum(1 for v in contour.getdata() if v)
    covered_n = sum(1 for v in covered.getdata() if v)
    check("outline traces the filled wordmark contour (dilated outline covers the edge)",
          contour_n > 0 and covered_n >= contour_n * 0.95,
          "%d/%d contour px covered" % (covered_n, contour_n))
    white_ol = sum(1 for yy in range(480, 720) for xx in range(480)
                   if olpx[xx, yy][0] > 180 and olpx[xx, yy][1] > 180 and olpx[xx, yy][2] > 180)
    orange_ol = sum(1 for yy in range(480, 720) for xx in range(480)
                    if olpx[xx, yy][0] > 180 and olpx[xx, yy][1] > 40 and olpx[xx, yy][1] < 150
                    and olpx[xx, yy][2] < 90)
    check("outline keeps the colours: white 'OS3' and orange 'Thing'",
          white_ol > 200 and orange_ol > 200, "white %d px, orange %d px" % (white_ol, orange_ol))

    # ---- 1.3.1: static logo has 'OS3' solid white and 'Thing' outline only ----
    # 'OS3' glyph interiors in the static splash are solid white.
    os3_core = fill_mask.filter(ImageFilter.MinFilter(5))
    os3_core_n = sum(1 for v in os3_core.getdata() if v)
    os3_core_white = sum(1 for yy in range(480, 720) for xx in range(480)
                         if os3_core.getpixel((xx, yy)) and min(px[xx, yy]) > 235)
    check("static 'OS3' letters are solid white",
          os3_core_n > 500 and os3_core_white >= os3_core_n * 0.98,
          "%d/%d core px white" % (os3_core_white, os3_core_n))
    # 'Thing' glyph interiors in the static splash stay background (outline only).
    thing_mask = Image.new("L", (480, 800), 0)
    tm = thing_mask.load()
    for yy in range(480, 720):
        for xx in range(480):
            v = px[xx, yy]
            if v[0] > 200 and 40 < v[1] < 150 and v[2] < 90 and v[0] > v[1] + 80:
                tm[xx, yy] = 255
    # The static Thing is the same outline band as the outline layer; a solid
    # Thing would cover far more pixels.
    thing_n = sum(1 for v in thing_mask.getdata() if v)
    ol_thing_n = sum(1 for yy in range(480, 720) for xx in range(480)
                     if olpx[xx, yy][0] > 200 and 40 < olpx[xx, yy][1] < 150
                     and olpx[xx, yy][2] < 90 and olpx[xx, yy][0] > olpx[xx, yy][1] + 80)
    check("static 'Thing' letters are outline only (same band as the outline layer)",
          thing_n > 2000 and abs(thing_n - ol_thing_n) <= thing_n * 0.10,
          "static %d px vs outline %d px" % (thing_n, ol_thing_n))

    # ---- logo.dump ----
    logo = open(logo_path, "rb").read()
    n_items = struct.unpack_from("<I", logo, 0x14)[0]
    names, entries = [], []
    for i in range(n_items):
        b = 0x40 + i * 0x40
        vals = struct.unpack_from("<8I", logo, b)
        nm = logo[b + 0x20:b + 0x40].split(b"\0", 1)[0].decode()
        names.append(nm)
        entries.append((nm, vals, logo[vals[3]:vals[3] + vals[2]]))
    check("logo.dump has the 2 stock items (bootup_spotify, burn_mode)",
          names == ["bootup_spotify", "burn_mode"], str(names))
    ok = all(v[0] == 0x27051956 and (zlib.crc32(payload) & 0xFFFFFFFF) == v[6]
             for _, v, payload in entries)
    check("both logo.dump items carry a valid CRC-32 and stock magic", ok,
          ", ".join("%s %08x" % (n, v[6]) for n, v, _ in entries))
    boot = entries[0]
    check("bootup_spotify payload == splash/bootup_spotify.bmp",
          sha(boot[2]) == sha(bmp_blob), sha(boot[2])[:16])

    stock = read_stock_logo()
    if stock is not None:
        same_burn = entries[1][2] == stock[struct.unpack_from("<8I", stock, 0x80)[3]:
                                              struct.unpack_from("<8I", stock, 0x80)[3] + 768138]
        check("burn_mode picture byte-identical to stock 1.3.0", same_burn)
        # page header identical; item table: only bootup_spotify's CRC field moved
        hdr_ok = logo[:0x40] == stock[:0x40]
        e0_new, e0_old = logo[0x40:0x80], stock[0x40:0x80]
        e1_ok = logo[0x80:0xC0] == stock[0x80:0xC0]
        e0_ok = (e0_new[:0x18] == e0_old[:0x18] and e0_new[0x1C:] == e0_old[0x1C:])
        check("logo.dump page header identical to stock; item table differs only in bootup_spotify CRC",
              hdr_ok and e0_ok and e1_ok,
              "header=%s entries=%s/%s" % (hdr_ok, e0_ok, e1_ok))
        check("logo.dump same length as stock", len(logo) == len(stock), str(len(logo)))
        check("bootup_spotify picture really changed vs stock",
              boot[2] != stock[0xC0:0xC0 + 768138])
    else:
        check("stock logo.dump available for byte comparison", False, "cache zip missing")

    out = {"checks": results, "passed": sum(1 for r in results if r["ok"]),
           "failed": sum(1 for r in results if not r["ok"]),
           "metrics": {"mascot_bbox": [mw, mh], "mascot_ratio": round(got, 4),
                       "vector_ratio": round(vr, 4), "mean_px_diff": round(mean_d, 3),
                       "max_px_diff": max_d, "wordmark_x": [left, right],
                       "white_avg": list(wavg), "orange_avg": list(oavg),
                       "hashes": {"splash_png": sha(open(png_path, "rb").read()),
                                  "bootup_bmp": sha(bmp_blob), "logo_dump": sha(logo)}}}
    with open(os.path.join(HERE, "splash_check.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)
    print("\n%d checks, %d passed, %d failed" % (len(results), out["passed"], out["failed"]))
    return 1 if out["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
