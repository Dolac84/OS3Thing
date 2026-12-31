# OS3Thing portrait boot splash (480x800)

The boot splash for the portrait Car Thing image. One drawing, rendered two
ways, because two components paint a splash before the dashboard appears:

| Where | What it is | File |
| --- | --- | --- |
| U-Boot boot logo (`logo` partition, `bootup_spotify` item) | 480x800 16-bit RGB565 BMP shown 1:1 on the 480x800 panel scan | `splash/bootup_spotify.bmp` -> patched into `logo.dump` by `build/build_image.py` |
| weston desktop background (`/etc/weston/background.png`) | 480x800 24-bit PNG, drawn at 1:1 under `background-type=scale` until Chromium paints | `splash/splash-480x800.png` -> copied to `overlay/etc/weston/background.png` |

`logo.dump` in this directory is the complete patched logo partition (stock
`burn_mode` picture untouched, `bootup_spotify` replaced, CRC updated) for
reference; the build regenerates it from the stock dump + `bootup_spotify.bmp`.

![OS3Thing splash](splash-480x800.png)

## Design

| Element | Choice |
| --- | --- |
| Background | `#121212` (same as weston `background-color=0xff121212` and Chromium's `--default-background-color`; quantises to RGB565 `0x1082` = the stock logo's background) |
| Mascot | the OS3Thing rabbit mascot from `ui/index.html` (`#mascot-tpl` path data reused verbatim, portrait.22): traced 103x135 head + two blade ears, **rim-less** flat cream `#EBE8E2` fill + black ink line (no white keyline), face measured from the reference sticker (slash/hook, X eye, heavier arc eye); 226 px wide, centred, top at y=180 |
| "OS3" | **Power Grotesk Regular** (the font rabbit.tech serves via `--font-power-grotesk`) in **solid white `#FFFFFF`** (1.3.1; portrait.22 was orange), cap height 58 px |
| "Thing" | **Figtree ExtraBold** (variable, wght 800) in **rabbit.tech brand orange `#FF4D06`**, **outline only** (1.3.1). Source of the hex: rabbit.tech's homepage markup header class `bg-[#FF4D06] sm:bg-[#FF5705]`. Spotify Mix is Spotify's exclusive custom typeface (2024, Dinamo; "designed just for us", trials only) with no redistribution licence, so it is not bundled and Figtree stays as the free adjacent style; cap height 58 px aligned with "OS3" |
| Wordmark | `OS3Thing` on one baseline (y=595), 4 px gap, ink box centred on x=240; ~371 px wide with >= 53 px side margins |

The whole canvas is drawn at 3x supersampling with Pillow and downsampled
with LANCZOS; `splash/make_splash.py` is deterministic (same fonts in -> same
bytes out).

## Fonts (`splash/fonts/`)

- `PowerGrotesk-Regular.otf` - fetched from rabbit.tech's own `/_next/static/media/`
  (weight 400). Rendered into the splash bitmap AND shipped in the page as
  `ui/fonts/PowerGrotesk-Regular.otf` (portrait.8: the whole dashboard uses
  Power Grotesk; Inter was removed). The splash itself is a bitmap, so the
  boot-time wordmark is unaffected by the page font.
- `Figtree[wght].ttf` - Figtree variable font from Google Fonts, SIL Open Font
  License 1.1 (`OFL-Figtree.txt`). Used only for the splash's "Thing" (not
  shipped in the image).

## Regenerate and check

```bat
cd C:\Users\nonmi\OS3\projects\carthing-portrait
python splash\make_splash.py        :: writes splash-480x800.png, bootup_spotify.bmp, logo.dump
copy /Y splash\splash-480x800.png overlay\etc\weston\background.png
python splash\check_splash.py       :: 19 headless checks, writes splash\splash_check.json
python build\build_image.py         :: build_image.py patches logo.dump + rootfs background.png
```

`check_splash.py` proves from the pixels that both pictures are 480x800, the
mascot's bounding box matches the vector mark's 0.768 width:height ratio (no
horizontal squish), the wordmark is centred with side margins, "OS3" is white
`#FFFFFF`, "Thing" is rabbit orange `#FF4D06`, and the logo partition's item
table/CRC/length are valid and otherwise identical to stock.

## Why the splash looked wrong before (portrait.3 and earlier)

- Stock Mira's `/etc/weston/background.png` is an **800x480** landscape "mira"
  wordmark. In the portrait build weston runs with `transform=normal` on the
  480x800 output and `background-type=scale`, which stretches the image to fill
  the output: 800x480 -> 480x800, i.e. squashed left/right by 0.6x horizontally.
  That is the "it changes to portrait and looks squished" screen.
- The stock `logo` partition's `bootup_spotify` BMP is a 480x800 buffer holding
  the landscape wordmark rotated 90 deg CCW, so U-Boot draws it sideways in the
  portrait panel orientation ("boots landscape"). It is replaced here by an
  upright 480x800 portrait image.
- The third stock logo (`burn_mode`, the "plug in USB" screen) is already
  upright portrait and is left untouched.

Details and evidence are in `docs/UPSTREAM.md` ("Boot splash") and
`docs/CHANGES.md` (1.3.0-portrait.4).

portrait.5: face strokes (slash, X eye, arc eye) scaled 0.8 about each
stroke centre with stroke widths, same paths in the page and `FACE` here.

portrait.22: mascot redrawn to the traced rim-less drawing (same paths as
`ui/index.html #mascot-tpl`: cream fill + black ink line, no white keyline,
measured face); wordmark "OS3" white, "Thing" rabbit orange `#FF4D06`; ink box
centred on x=240.

portrait.25: `make_splash.py` also writes `splash-wordmark-480x800.png` - the
same background and wordmark with no rabbit - copied to `ui/splash-bg.png`.
The U-Boot/weston pictures stay still (a BMP and a PNG cannot move); the
Chromium page paints `#boot-splash` over the dashboard with that wordmark and
the rabbit as animated SVG, so boot continues from the still frame into the
same picture (see `ui/README.md`, "Animated boot splash"). `check_splash.py`
verifies the wordmark-only PNG matches the full splash below y=500 and is
byte-identical to `ui/splash-bg.png`.

portrait.26: `make_splash.py` also writes `splash-outline-480x800.png` - the
same picture with the wordmark drawn as a hollow contour band (stroke ~3.3 px,
no fill; `OUTLINE_R = 5` at 3x, band = dilate(r) - erode(r) on the same glyph
masks) - copied to `ui/splash-outline.png`. The page starts on that outline and
wipes `splash-bg.png` over it (1.25 s, timed to the splash's own lifetime), so
the wordmark fills from hollow to solid as boot proceeds. `check_splash.py`
verifies the outline is 480x800 on `#121212`, hollow inside the glyphs, traces
the filled wordmark contour, keeps white "OS3" / orange "Thing", and matches
`ui/splash-outline.png` byte for byte.

portrait.27: the still splash pictures are unchanged. The Chromium page overlay
`#boot-splash` now adds a stamp and a medium burst on the hit (end of the 1.25 s
wordmark fill), drawn as SVG/CSS from the existing assets - no new image and no
image-size change (`ui/splash-bg.png`, `ui/splash-outline.png` unchanged). See
`ui/README.md`, "Animated boot splash".
