# Exact changes from stock Mira 1.3.0

Base: `mira_firmware_v1.3.0.zip` (SHA-256 `694c0bbf...aab84d6`).
Output: `carthing-portrait-1.3.0-portrait.2.zip` (SHA-256
`728a712ff6c0cb20a1fc93a5bb7419d470f0ecb971588d481f11dfb45d1a5e66`,
507,819,600 bytes; rootfs SHA-256
`7faf50e94403ea31083156bbb3ccf3e67e5b639a3a4d53a661a83e33c0f4b32b`).

The zip-level and rootfs-level structure below is unchanged from the first
portrait build (`1.3.0-portrait.1`); later builds change more (portrait.2
`/etc/mira/ui/**`, portrait.3 the os3voice helper tree, portrait.4
`/etc/weston/background.png` and the `logo.dump` zip entry) - see the
date-stamped sections at the end of this file.
Machine-generated copy of the numbers and listings below:
`output/CHANGES-generated.txt` (written by `build/build_image.py` each build);
`output/build-report.json` has the same data as JSON.

## Zip level

18 entries in the same order as stock. 15 are byte-identical to stock
(`boot_a.dump`, `boot_b.dump`, `boot_hwpart_mira.bin`, `bootloader.dump`,
`dtbo_a.dump`, `dtbo_b.dump`, `env.txt`, `factory_dtb.bin`, `fip_a.dump`,
`fip_b.dump`, `logo.dump`, `misc.dump`, `superbird.dtb`, `vbmeta_a.dump`,
`vbmeta_b.dump`). Changed:

| Entry | Stock | This image |
| --- | --- | --- |
| `system_a.ext2` | SHA-256 `e6486642...ac2d9cc8` | SHA-256 `3a6b9110...f01868e` (same 541,065,216 bytes) |
| `system_b.ext2` | same as stock system_a | same as new system_a (both slots get the patched rootfs) |
| `meta.json` | `"version": "1.3.0"` | `"version": "1.3.0-portrait.1"` (nothing else in meta.json changes; flash recipe untouched) |

## Rootfs level

Everything below is inside `system_a.ext2` / `system_b.ext2`.

### 1. `/etc/weston/weston.ini`

```diff
@@ -17,7 +17,7 @@
 [output]
 name=LVDS-1
 mode=480x800@60
-transform=90
+transform=normal
 
 [libinput]
 natural_scroll=true
```

That is the whole file change (390 bytes; `[core]`, `[shell]`, `[input-method]`
soft keyboard, `[libinput]`, `[keyboard]` blocks untouched).

### 2. `/etc/mira/ui/**` - Mira's Spotify UI replaced by the dashboard

The builder wipes the directory and writes the 8 files from `ui/` (as it must:
the old `index.html` and the kept Inter fonts live at the same paths). The
**net** difference from stock, verified by a whole-rootfs tree listing and by
content hashes:

Removed (13 files + 1 dir):

```
assets/                                    (directory)
assets/index-legacy-B5YlEXdd.js
assets/polyfills-legacy-CNWzfoet.js
fonts/NotoNaskhAR-VF.woff2
fonts/NotoSansBN-VF.woff2
fonts/NotoSansDV-VF.woff2
fonts/NotoSansGK-VF.woff2
fonts/NotoSansHE-VF.woff2
fonts/NotoSansJP-VF.woff2
fonts/NotoSansKR-VF.woff2
fonts/NotoSansSC-VF.woff2
fonts/NotoSansTA-VF.woff2
fonts/NotoSansTC-VF.woff2
fonts/NotoSansTH-VF.woff2
```

Added (3 files), copied verbatim from `ui/`:

| File | Bytes |
| --- | ---: |
| `style.css` | 26,719 |
| `app.js` | 65,472 |
| `README.md` | 10,756 |

Changed (1 file):

| File | Stock | This image |
| --- | ---: | ---: |
| `index.html` | 1,172 bytes | 18,169 bytes |

Unchanged (4 files, byte-identical to stock - reused from Mira's own bundle):
`fonts/Inter-Bold.woff2`, `fonts/Inter-Medium.woff2`,
`fonts/Inter-Regular.woff2`, `fonts/Inter-SemiBold.woff2`.

All `/etc/mira/ui` files are 0644 root:root; `/etc/mira/ui` and
`/etc/mira/ui/fonts` are 0755 root:root.

### 3. `/etc/mira/version.txt`

```diff
-v1.3.0
+v1.3.0-portrait.1
```

### 4. Left unchanged on purpose

- `/usr/lib/udev/rules.d/97-touchscreen.rules` - still the stock `event2`
  matrix + `WL_OUTPUT="DSI-1"`. `event2` is `aml_vkeypad` (a keyboard), so the
  rule does not touch the touchscreen (`event3`); with `transform=normal` touch
  maps 1:1 without any calibration matrix. Byte-verified identical to stock.
- `/etc/sv/*` services, `/usr/sbin/go-librespot` (Mira daemon incl. Bluetooth
  PAN auto-connect), `/etc/go-librespot/config.yml`, Chromium 69 + its run
  script, `static-web-server` (mira-ui service), weston binary, kernel, boot
  images, other partitions, voice stack (`/usr/lib/mira/voice`,
  `/usr/share/mira/voice`, 129.4 MiB), `/etc/weston/background.png`,
  `97-keys.rules`, `97-rotary.rules`.

## Rootfs size vs the 516 MiB slot cap

| | Blocks (4 KiB) | MiB |
| --- | ---: | ---: |
| Filesystem size (fixed by the slot) | 132,096 | 516.00 |
| Stock used (132,096 - 7,400 free) | 124,696 | 487.09 |
| New used (132,096 - 12,984 free) | 119,112 | 465.29 |
| Delta | -5,584 | -21.80 |
| Free in new image | 12,984 | 50.71 |

The new rootfs fits with 50.71 MiB to spare, so the voice bundle is **not**
dropped. `e2fsck -fn` is clean; the image file is still exactly 541,065,216
bytes (516 MiB).

## Deterministic timestamps

So that two builds are byte-identical, the builder pins every inode it creates
or touches (atime/mtime/ctime/crtime), the dtime of the freed inodes, and the
ext4 superblock write time `s_wtime` to 2026-12-20T00:00:00Z (the superblock
CRC-32C is recomputed). Consecutive builds produced SHA-256
`728a712f...1a5e66` for the zip and `7faf50e9...c0f4b32b` for the rootfs.

## mira-firmware source patch (for the full source build)

`patches/mira-firmware-v1.3.0-portrait.patch` applies cleanly (`git apply
--check`) to mira-firmware at tag `v1.3.0` (`6a0bb81b...`):

- `resources/config/weston.ini`: `transform=90` -> `transform=normal`
- new `scripts/stages/20/25-carthing-ui.sh`: after `20-mira-ui.sh`, replace
  `/etc/mira/ui` with the files from `$CARTHING_UI_DIR` (default
  `./carthing-ui` next to `build.sh`)
- `Dockerfile`: `COPY carthing-ui/ /work/carthing-ui/` (the upstream Docker
  context does not include the page otherwise)

Building that route with `IMAGE_VERSION=v1.3.0-portrait.2` yields the same
`/etc/mira/version.txt` and flash label. The source build itself was not run
here; see README.

## 1.3.0-portrait.2 - the five fixes + mascot (only `ui/` changed)

Still only the same three zip entries differ from stock (`meta.json`,
`system_a.ext2`, `system_b.ext2`); inside the rootfs only `/etc/mira/ui/**`
(4 files), `/etc/weston/weston.ini` and `/etc/mira/version.txt` differ.
`/etc/mira/ui` file sizes: `index.html` 18,169; `style.css` 26,719; `app.js`
65,472; `README.md` 10,756; the 4 Inter woff2 byte-identical to stock.

| # | Problem on the flashed portrait.1 | Actual cause | Change in `ui/` |
| --- | --- | --- | --- |
| 1 | Swipe between pages did nothing | `app.js` had **no** swipe/touch gesture handler at all - only `click` listeners on the dots and transport buttons. The device's Chromium 69 also reports `maxTouchPoints = 0` (`ontouchstart` absent) and delivers panel touches as pointer/mouse events | `wireSwipe()`: `pointerdown/move/up/cancel` on `window` (touch+mouse fallback if no `PointerEvent`); >= 64 px horizontal, |dx| > 1.5|dy|, <= 1.2 s; left = next, right = previous, wraps the 5 cards; starts on button/input/dot ignored; capture-phase click guard swallows the click a swipe leaves. `touch-action: none` on html/body |
| 2 | Page indicators clipped by the dial | `#nav { bottom: 13px; justify-content: center }` -> dots at y 773..787, x ~200..280: inside the bottom dead band and under the centred dial overhang | `#nav { left: 22px; bottom: 52px; justify-content: flex-start }` -> dots x 22..126, y 734..748. Home hint right-aligned so they do not touch. 5 dots (new OS3 card) |
| 3 | Bluetooth not enabled / no pairing setting | Adapter was already powered (`hci0`, rfkill unblocked, BlueZ `Powered: yes`, name Mira); the page only *listed* paired devices and had no pairing UI | New Bluetooth sheet (`#bt-overlay`): open from status card **Pair / manage** or auto-open on `GET /bluetooth/pairing` pending; `POST /bluetooth/discover/on` (re-posted every 3 s) + `/off`; shows the daemon's passkey (daemon is the DisplayYesNo agent, auto-accepts); `/bluetooth/known` list with connect (`POST /bluetooth/known/<addr>/connect`) and two-tap forget (`/forget`). Status card now reads `/bluetooth/known` |
| 4 | Weather not enabled | Device has no Wi-Fi; with the USB tether down open-meteo was unreachable (showed `--` / Offline). With the tether up the device reaches open-meteo (HTTP 200) and the page fetched real weather (6.2 C, code 63). Location knob was the Portland placeholder | `PLACE` -> Maple Valley, WA (47.3923, -122.0432); `WEATHER_API` knob + `?wapi=` seam; "No signal" when a lookup fails, cache kept, retry 15 s -> 30 s -> ... -> 10 min; "Connecting..." while first load is in flight |
| 5 | No OS3 web UI | The real OS3 web UI `https://os3.rabbit.tech` throws `SyntaxError: Unexpected token ?` in Chromium 69 and renders blank (probe: `tests/results/os3_webui.json`), so it cannot be embedded or loaded here | 5th card **OS3**: an OS3 thin terminal over the OS3 gateway API - gateway key -> `POST /session-directory/route` (optional) -> WebSocket `/ws` `init`/`init_ack` -> `chat.message` both ways; 3 quick-prompt chips, text box + Send. No key = setup note, no network. Knobs `OS3_BASE`, `OS3_GATEWAY_KEY`; seams `?os3base=`, `?os3key=` |
| + | Rabbit design was a generic bunny | - | Home-card bunny redrawn to the rabbit.tech mascot mark: white block head + two blade ears (dark groove), left slash, X eye, arc eye, brand orange `#FF4D06` zzz; inline SVG in the same 360x300 stage, bob + ear sway via CSS transforms |

Also updated: `ui/README.md` (all knobs, sheet, OS3 card, swipe), `README.md`,
`docs/VERIFICATION.md`, `docs/UPSTREAM.md`, `docs/SPEC-dashboard.md`.
Knobs added: `POLL_BT_OPEN_MS`, `WEATHER_RETRY_MIN_MS`, `SWIPE_*`, `OS3_*`.
Test seams added: `?wapi=`, `?os3base=`, `?os3key=`; `window.__dash` now also
exposes `place`, `weatherUrl`, `loadWeather`, `os3Send`, `openBt`, `closeBt`.

---

# 1.3.0-portrait.3 - voice control of OS3 (2026-12-20, UTC)

Image: `output/carthing-portrait-1.3.0-portrait.3.zip`, 507,731,362 bytes,
SHA-256 `122f1e11947c96340ca1505391dfb80a977b5917d25a75f13805b6580c98ce8b`,
rootfs SHA-256 `8e7074c118f37504ccab2daf685d6b7edb0f219b8cd48e101891b4632ecfce23`,
`v1.3.0-portrait.3`, rootfs 465.33 MiB of 516 MiB (50.67 free), two consecutive
builds identical. `verify_image.py`: 30/30.

## What was read on the device (read-only) before designing

- Running daemon has `voice.enabled/wake/sherpa_enabled: true` (live config on
  `/var/local/etc/go-librespot/config.yml`). Processes: `oww_wake
  mel embedding hey_mira --mic hw:0,0 --threshold 0.40` (RSS 7 MB) and
  `sherpa_asr_server <zipformer int8> 4 greedy_search` (RSS 256 MB), both spawned
  by the daemon.
- `/proc/asound/card0/pcm0c/sub0/status`: `state: RUNNING`, `owner_pid` =
  oww_wake. One capture device (`hw:0,0`), one subscriber; no PulseAudio
  (`/run/pulse` absent). Chromium 69 kiosk has no sound server, so getUserMedia
  cannot capture the mic -> a native helper is required.
- Toolbox on device: busybox 1.34.1 (`httpd`, `flock`, `awk`, `mkfifo`, ...),
  bash 5.3, curl, static-web-server; no compiler.
- Stock voice assets: `/usr/lib/mira/voice/{bin/{oww_wake,sherpa_asr_server,espeak-ng},libs}`,
  `/usr/share/mira/voice/{models/{melspectrogram,embedding_model,hey_mira}.tflite,zipformer/sherpa-onnx-zipformer-gigaspeech-2023-12-12}`.
- runit: services are symlinks in `/etc/runit/runsvdir/default/` (current ->
  default); `/etc/sv/<svc>/{run,supervise}`.
- `openssl`, `espeak-ng` exist; `espeak-ng` is g2p only. The device has no
  speaker/audio output -> replies are text only.

## Voice helper (reuses Mira's wake + Zipformer, no new binaries)

| Rootfs path | Mode | Role |
| --- | --- | --- |
| `/etc/os3voice/voice.sh` | 0755 | owns `hw:0,0`; wake listener via `oww_wake --threshold 0.40 --clip <state>/clip.wav`; persistent `sherpa_asr_server`; PTT via `oww_wake --threshold 0 --min-secs 0.2 --hang-secs 0.7 --cmd-secs 8`; publishes `state.json` (`rev/state/text/source`) |
| `/etc/os3voice/www/cgi-bin/state` | 0755 | busybox httpd CGI `GET /cgi-bin/state` (CORS `*`, no-store) |
| `/etc/os3voice/www/cgi-bin/ptt` | 0755 | CGI `POST /cgi-bin/ptt?go=start\|cancel` |
| `/etc/sv/os3voice/run` | 0755 | runit service `exec /usr/bin/bash /etc/os3voice/voice.sh` |
| `/etc/runit/runsvdir/default/os3voice` | symlink | -> `/etc/sv/os3voice` |
| `/etc/sv/go-librespot/run` | 0755 | stock + a block that sets voice.enabled/wake/sherpa_enabled false in the live config before exec |

The daemon's Spotify-only voice is off because the mic is single-owner and the
live config is on `/dev/data` (survives a flash). Memory after: one `oww_wake`
+ one Zipformer sidecar = same as stock. Wake word "hey mira" now goes to OS3.

## Page (`ui/`)

- OS3 card: voice row with `#os3-mic` Talk/Cancel button and `#os3-voice-hint`;
  `VOICE_CTL` = `http://127.0.0.1:8979/cgi-bin`, `VOICE_POLL_MS` = 400,
  `?voicectl=` seam. Poll `GET /cgi-bin/state` (no-store); new `rev` + text ->
  switch to OS3 card -> `os3Send(text, 'voice')`; queued in `state.os3.pending`
  until `init_ack`; without a key the transcript is logged as heard text.
- KeyM hold >= 600 ms on the OS3 card -> `voiceStart()`; short tap still toggles
  veil; double-tap within 350 ms still opens screensaver.
- Voice user messages get class `voice` (dashed bubble).

Sizes: `index.html` 18,706; `style.css` 27,828; `app.js` 72,579;
`README.md` 12,787; 4 Inter woff2 unchanged.

## Tests added

- `tests/run_page_tests.mjs`: mock voice helper on the mock server
  (`/cgi-bin/state`, `/cgi-bin/ptt`); 3 new tests (PTT click -> state -> mock OS3
  socket -> reply; wake transcript switches card; KeyM hold; cancel; short tap
  veil; no-key path; helper down). 27/27 tests pass.
- `tests/run_voice_helper_test.mjs` + `tests/voice_helper_test.sh`: runs
  `voice.sh` and both CGI scripts under host bash against stub
  `oww_wake`/`sherpa_asr_server` that speak the real line protocol. 17/17.
- `build/verify_image.py`: 30 checks (overlay hashes/modes, symlink, whole-tree
  diff now expects the helper tree, go-librespot run block, version).

# 1.3.0-portrait.4 - OS3Thing portrait boot splash (2026-12-20, UTC)

Image: `output/carthing-portrait-1.3.0-portrait.4.zip`, 507,733,962 bytes,
SHA-256 `677797db1009be5ae341c12128b13bea9be44fe3be25018d3644d85a46587547`,
rootfs SHA-256 `fdc0b2970f408d1499f201187e191dce04a8723a5fd95b8d29910ebbd694dc38`,
`v1.3.0-portrait.4`, rootfs 465.36 MiB of 516 MiB (50.64 free), two consecutive
builds identical. `verify_image.py`: 36/36. `splash/check_splash.py`: 18/18.

## What the splash actually is

Two components paint a splash before the dashboard:

| Stage | Component | Asset | Stock Mira 1.3.0 |
| --- | --- | --- | --- |
| power-on -> kernel/init | U-Boot (`preboot` -> `init_display`) | `logo` partition, `bootup_spotify` item = a 768,138-byte 480x800 16-bit RGB565 BMP inside `logo.dump` | the 800x480 "mira" wordmark **rotated 90 deg CCW** into a 480x800 buffer |
| weston start -> Chromium first paint | weston desktop-shell (`background-type=scale`) | `/etc/weston/background.png` | 800x480 landscape "mira" wordmark |

There is no Plymouth, kernel logo or initramfs splash in the image
(`skip_initramfs`; the kernel cmdline `logo=osd0,loaded,0x1f800000` makes the
Amlogic DRM driver keep the bootloader's OSD picture up until weston repaints).

Why it looked wrong in portrait (all inferred from the image/config, not yet
seen on the flashed portrait.4 device; the symptom itself is Dolac's report):

- In stock, weston runs `transform=90` and the UI is an 800x480 landscape page
  on the 480x800 panel scan, so the U-Boot picture (rotated 90 deg in its BMP)
  appears upright. In the portrait build weston is `transform=normal` and the
  device is held portrait, so the same U-Boot picture is seen sideways - the
  "Mira logo boots landscape" screen.
- When weston starts it draws `/etc/weston/background.png` with
  `background-type=scale`, which stretches the 800x480 stock image to the
  480x800 output (0.6x horizontally, 1.67x vertically) - the "changes to
  portrait and gets squished left/right" screen.

## What changed

1. **`logo.dump` (zip entry, written to the `logo` partition).** Only the
   `bootup_spotify` picture is replaced with `splash/bootup_spotify.bmp`: a
   480x800 16-bit RGB565 BMP, same 768,138 bytes and stock header layout (same
   masks 0xF800/0x07E0/0x001F), pixel data now the upright portrait OS3Thing
   splash. Item table CRC `19f62ec2` -> `3a9f02d4`; page header, both item
   names/sizes/offsets, the `burn_mode` picture (already upright portrait) and
   the file length are unchanged. `meta.json`'s flash recipe still restores
   the `logo` partition from `logo.dump`, so Terbium writes the new splash.
2. **`/etc/weston/background.png`** replaced with the 480x800 24-bit PNG
   `splash/splash-480x800.png` (same drawing). `weston.ini` is unchanged
   (`weston.ini diff vs stock is exactly the transform line` still holds).
3. `/etc/mira/version.txt` and `meta.json` version -> `1.3.0-portrait.4`.
4. Everything from portrait.3 is kept (os3voice helper, page, UI, weston
   transform=normal).

## The logo (`splash/`, from `make_splash.py`)

| Element | Value |
| --- | --- |
| Background | `#121212` (RGB565 `0x1082`, same as the stock logo's background and weston's `background-color`) |
| Mascot | rabbit.tech mark, path data reused verbatim from `ui/index.html` `#bunny-svg` (block head, two blade ears, slash, X eye, arc eye as background cut-outs), 226 px wide, centred |
| "OS3" | Power Grotesk Regular (rabbit.tech's `--font-power-grotesk`), white, cap height 58 px |
| "Thing" | Figtree ExtraBold (wght 800), Spotify green `#1DB954`, cap height 58 px on the same baseline |
| Wordmark | `OS3Thing` centred, x 53..424, baseline y=595 |

Rendered at 3x with Pillow then LANCZOS-downsampled. Sources, fonts and
provenance are in `splash/README.md`.

Files: `splash/make_splash.py` (renderer), `splash/fonts/` (Power Grotesk
Regular + Figtree OFL), `splash/splash-480x800.png`,
`splash/bootup_spotify.bmp`, `splash/logo.dump` (built partition dump),
`splash/check_splash.py` + `splash/splash_check.json`,
`overlay/etc/weston/background.png`.

`build/build_image.py` now validates both splash inputs, patches
`logo.dump` in the stage dir, writes `background.png` into the rootfs and
records the splashes in `build-report.json` / `CHANGES-generated.txt`.
`build/verify_image.py` checks the logo partition structure/CRC/burn_mode,
the BMP/PNG dimensions and that `background.png` in the rootfs is the overlay
file while everything else in the boot path is untouched.

Screenshots: `tests/screenshots/boot_splash.png` (Chromium 69 headless at
480x800 loading `tests/fixtures/splash_view.html`, which reproduces weston's
`background-type=scale`), `tests/screenshots/boot_splash_compare.png` (stock
U-Boot logo as seen in portrait | stock weston background squished | new).

# 1.3.0-portrait.5 - smaller mascot face; wake-model drop-in (2026-12-20, UTC)

Image: `output/carthing-portrait-1.3.0-portrait.5.zip`, 507,735,874 bytes,
SHA-256 `5ecdd4f56cb958a8cba95acb6f3ea8757b4d01c9b64dbdbe23901646bd4b398b`,
`meta.json` + `/etc/mira/version.txt` = `1.3.0-portrait.5`, rootfs 465.36 MiB of
516, two consecutive builds identical.

| Where | Change |
| --- | --- |
| `ui/index.html` `#bunny-svg` face paths | all four face strokes scaled 0.8 about each stroke's own centre, stroke widths x0.8: slash `M317.8 641 Q338.6 660.2 348.2 697` sw 10.4; X `M399.7 712.8 L421.3 783.2` sw 12 and `M368.1 727.3 L432.9 769.7` sw 12; arc `M464.8 766.6 Q516 707.4 567.2 763.4` sw 18.4 |
| `splash/make_splash.py` `FACE` | same four paths/widths -> `splash-480x800.png`, `bootup_spotify.bmp`, `logo.dump` (CRC `e0ad83c1`), `overlay/etc/weston/background.png` re-rendered |
| `overlay/etc/os3voice/voice.sh` | wake classifier path from `OS3VOICE_WAKE_MODEL`, else `/var/local/os3voice/wake.tflite` if present (survives flash), else stock `hey_mira.tflite`; both oww_wake calls use it |
| `tests/run_page_tests.mjs` | mascot test asserts the four new stroke widths |
| `build/build_image.py`, `build/verify_image.py`, version.txt | version `1.3.0-portrait.5` |

Wake word "OS3": **not changed**. `oww_wake` takes any openWakeWord TFLite
classifier, but no OS3 model exists (openWakeWord presets, the Home Assistant
community collection, HuggingFace all checked) and training one needs the
Linux-only openWakeWord pipeline (~2,000 h negative feature file, ~11 h
validation set, AudioSet/FMA/RIR, Piper TTS, PyTorch + TF conversion, GPU
hours); Luminox has no WSL. "OS3" is also acoustically weak (two fricatives, no
vowel anchor; "hey OS3" is the better phrase). The drop-in path means a trained
`hey_os3.tflite` placed at `/var/local/os3voice/wake.tflite` switches the
hotword with no rebuild.

Verified off-device: `splash/check_splash.py` 18/18 (BMP/PNG 480x800, mascot
226x307 ratio 0.736 vs 0.727, centred, logo.dump CRC/layout); page harness 27/27
(Chromium 69 headless; 23 mascot checks incl. widths); voice helper 17/17;
`verify_image.py` 36/36; `tests/screenshots/boot_splash.png` and
`boot_splash_compare.png` re-rendered.

Not verified: the smaller face on the panel / boot splash; a future OS3 model;
everything from portrait.3/4 on hardware.


# 1.3.0-portrait.6 - home-dial voice + listening mascot; voice controls Spotify and OS3 (2026-12-20, UTC)

Image: `output/carthing-portrait-1.3.0-portrait.6.zip` (supersedes `1.3.0-portrait.5`),
507,714,584 bytes, SHA-256 `c2c0d44370d3903c5075520011576a180769bef8bf7393fc1666a4381942ca82`,
rootfs SHA-256 `b1fee04adf05992831ea83c0999e48eb0e99606a313a8694ae0c0ca1eafe2c8a`,
`meta.json` + `/etc/mira/version.txt` = `1.3.0-portrait.6`, rootfs 465.37 MiB of 516, two consecutive builds identical.

## 1. Dial press on the home card = voice to OS3 (stays on home)

- `Enter` on the home card now starts mic listening (`POST /cgi-bin/ptt?go=start`, the same helper call Talk makes) instead of going to the playing card. The old home -> playing dial-click action is gone.
- A second dial press while listening/transcribing posts `ptt?go=cancel` and returns to idle; a press while idle starts listening; presses while the helper is down post nothing and show `Voice helper not running` on the home hint.
- The page stays on the home card. The transcript is still sent to the OS3 gateway as `chat.message` and the reply is stored in the OS3 card log (viewable later when the user opens the card). Only transcripts started by the home dial stay put; wake word / Talk / KeyM hold still switch to the OS3 card as before.
- Home hint (`#home-hint`, right-aligned above the nav dots) shows the voice state: default `Dial Â· swipe Â· 1â€“4 Â· Press dial to talk`, `Listeningâ€¦ press dial to cancel`, `Transcribingâ€¦`, `Voice helper not running`, or `Press dial to talk Â· OS3 not configured`.
- Other cards' controls are unchanged (playing/lyrics Enter = play/pause, status Enter = refresh, os3 Enter = send text box).

## 2. Rabbit mascot: more active + listening pulse waves on top

- `.bunny-hop` wrapper: 13 px hop + Â±2Â° sway on a 2.5 s loop (was a 6 px bob on 5.6 s); ears wag Â±6Â° / Â±4.5Â° on 2.9 s / 3.4 s (was Â±2.2Â° on 6.2 s).
- `#bunny.is-listening`: hop speeds to 1.15 s, ears to 1.1 s / 1.35 s, and the new `#bunny-pulses` layer (three accent `#ffcf8a` rings, the last child of `#bunny-svg` so they painted on top of the rabbit; portrait.13 moved the layer before `.bunny-hop` so the rings paint behind the rabbit) animates `pulseRing` from the mascot centre (cx 180, cy 190), 2.1 s, 0.7 s stagger. `is-thinking` shows the faster hop while transcribing.
- The listening class is driven by the same helper state poll, so home dial, Talk button and wake word all show it. Animations pause under the veil/screensaver (`body.is-veiled`). `prefers-reduced-motion` is Chrome 74 and filtered by the Chromium 69 compat scan, so it is not used.

## 3. Voice controls Spotify locally as well as chatting to OS3 (user amendment)

- Every voice transcript (home dial, Talk button, KeyM hold, wake word) now runs the local Spotify intent router in `ui/app.js` (`voiceParseSpotify` / `voiceRunSpotify`) AND is sent to OS3 as `chat.message`.
- Rule (no double-trigger): after optional lead words (`hey`, `mira`, `ok`, `can`, `please`...) and trailing `please`/`now`, the WHOLE transcript must match a fixed command-phrase list. So `hey can you pause the video on my PC` and `play the video on my pc` are not Spotify commands; `back in black` is not `previous`; `next to you` is not `next`.
- Routes used (all live on the existing Mira daemon at 127.0.0.1:3678; source read in mira-daemon `api_server.go` / `player.go` / `api_voice.go`):
  - pause/stop -> `POST /player/pause` (no body)
  - resume/play/continue -> `POST /player/resume` (no body; falls back to `/player/resume_last` on HTTP error)
  - next/skip -> `POST /player/next` body `{}`
  - previous/go back/back -> `POST /player/prev` (no body)
  - volume up/down -> `POST /player/volume` `{volume: +/-6553, relative: true}` (daemon `voiceVolumeStep = MaxStateVolume/10 = 65535/10`)
  - `play <song/artist>` -> `POST /player/search {query}` then `POST /player/play {uri}`
  - `queue <song/artist>` -> `POST /player/search {query}` then `POST /player/add_to_queue {uri}`
- Mira's own parser is NOT reused: the daemon voice service is disabled (`voice.enabled false` makes `/voice/trigger` return 503), and enabling it would start a second wake listener competing for `hw:0,0`. No new mic listener was added; the helper still owns the mic.
- Local actions are noted as `Spotify: <action>` sys lines in the OS3 log. Without an OS3 key the local Spotify command still runs and the transcript is still logged as heard.

## Files changed

`ui/index.html`, `ui/style.css`, `ui/app.js`, `ui/README.md`, `docs/CHANGES.md`, `docs/VERIFICATION.md`, `docs/SPEC-dashboard.md`, `tests/run_page_tests.mjs`, `build/build_image.py`, `build/verify_image.py`, `build/tools/mirror_project.py`, `overlay/etc/mira/version.txt`, `README.md`, output changelog + screenshots.

## Verification (off-device)

- `node tests/run_page_tests.mjs`: 32/32 PASS (Chromium 69 headless 480x800; new tests for home-dial start/cancel, listening class + pulse layer top order, home-delivered transcript, pause transcript hits player AND chat, ambiguous transcript chat-only + no player route, router table, play/queue/volume/next/resume routes).
- `node tests/compat_check.mjs`: 0 violations. `node tests/run_voice_helper_test.mjs`: 17/17 (helper unchanged). `build/verify_image.py`: 36/36. Two builds byte-identical.
- Screenshots: `tests/screenshots/home_idle.png`, `home_listening.png` (pulses visible over the rabbit), `home_voice_log.png`.

Not verified on hardware: everything on the Car Thing (flash needed); real Spotify search, real active-device control and the daemon's HTTP status codes for /player/* on the device; real ASR wording for commands.

# 1.3.0-portrait.7 - community wake-word TFLite classifiers installed (2026-12-20, UTC)

Image: `output/carthing-portrait-1.3.0-portrait.7.zip` (supersedes `1.3.0-portrait.6`),
507,475,836 bytes, SHA-256 `fd11c41462432a18df0314de4e2bd3865dc73cf1073c6c4d4da882900c4750d9`,
rootfs SHA-256 `6159af84f11510a180e3f2a011209d0f9a284786b076a17063e17f2661e150bf`,
`meta.json` + `/etc/mira/version.txt` = `1.3.0-portrait.7`, rootfs 466.78 MiB of 516 MiB (49.22 free),
two consecutive builds identical. Contains everything from portrait.6 (home-dial voice,
listening mascot, local Spotify voice router).

## Wake-word classifiers (source: `fwartner/home-assistant-wakewords-collection` `en/`)

Checked the repo's `en/` folder via the GitHub API and its full recursive tree
(124 `.tflite` files), plus dscripka/openWakeWord v0.5.1 release assets
(alexa, hey_jarvis, hey_mycroft, hey_rhasspy, timer, weather - no bare
`computer`/`jarvis`). All seven requests are in the fwartner `en/` tree except
the exact spelling `oi_fuckwit`: the repo folder is `oi_fuckwhit`. That
`oi_fuckwhit` model is the same phrase (spelling variant) and is installed
under its real name; no `oi_fuckwit` file exists anywhere in that repo.

| Phrase asked | Result | Source path (`en/...`) | Installed file (`/etc/os3voice/wake/`) | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| computer | FOUND (v2) | `computer/computer_v2.tflite` | `computer.tflite` | 207,512 | `411db364955bf7b7a13a50d732a8b59c129e2fbe130a54f9eb3c20ca183bc4d0` |
| jarvis | FOUND (v2) | `jarvis/jarvis_v2.tflite` | `jarvis.tflite` | 207,512 | `cb2102fc9a76d4e02a740760d5ba2060978d766869489000b3565c8c4f8493a5` |
| ok_computer | FOUND | `ok_computer/ok_computer.tflite` | `ok_computer.tflite` | 206,380 | `b22dadba0f1c6ac2549a1336e8938f3e2366b3f43a3e95a622ca897aa5a3477a` |
| ok_jarvis | FOUND | `ok_jarvis/ok_jarvis.tflite` | `ok_jarvis.tflite` | 206,380 | `e38bf1970b4954f3a63e3cec53d866dd068d37d132f20ffc74bc620901cd81c2` |
| yo_homie | FOUND | `yo_homie/yo_homie.tflite` | `yo_homie.tflite` | 207,512 | `aef45ee0ff55accfde78f88db432a1cf123386f5d3d2acbd58efe2ce4a99c772` |
| yo_bitch | FOUND | `yo_bitch/yo_bitch.tflite` | `yo_bitch.tflite` | 206,380 | `8d46171d94e9d5afef533d82b7e5f579217a5d755f73f9931458778c080e126a` |
| oi_fuckwit | NOT FOUND as spelled; `oi_fuckwhit` FOUND (v2) | `oi_fuckwhit/oi_fuckwhit_v2.tflite` | `oi_fuckwhit.tflite` | 206,748 | `14c556911cd5f7e7980b2b17c824f1aecdcaaad9b7822873db4c9017633bb8af` |

Raw URL pattern: `https://raw.githubusercontent.com/fwartner/home-assistant-wakewords-collection/main/en/<folder>/<file>`.
Phrases per the collection's own READMEs: computer/jarvis react to bare and
"hey" forms (v2 chosen: less false positives; v1 also exists alongside);
ok_computer, ok_jarvis, yo_homie, yo_bitch, oi_fuckwhit react to their phrase.
Each file is a TFLite flatbuffer (`TFL3` at byte 4); stock
`/usr/share/mira/voice/models/hey_mira.tflite` is untouched and remains the
default. Installed with `manifest.json` (same dir) recording name, phrase,
source path/URL, bytes and sha256; mode 0644 root:root.

## Selecting a model on the device

No picker/setting UI was added. `voice.sh` resolves the classifier as:
`OS3VOICE_WAKE_MODEL` env, else `/var/local/os3voice/wake.tflite` if present
(survives a flash - `/var` is `/dev/data`), else stock `hey_mira.tflite`.
So to switch: `cp /etc/os3voice/wake/jarvis.tflite /var/local/os3voice/wake.tflite`
and restart the `os3voice` service (or reboot); remove that file to go back to
hey Mira. `OS3VOICE_WAKE_MODEL=/etc/os3voice/wake/<file>` works too if the
service environment is edited. The page's UI text still says "hey Mira" (the
default model) because no picker exists yet.

## Verification

- `build/verify_image.py`: 38/38 PASS (adds wake models: 7 TFLite + manifest
  present, 0644, hashes match overlay and manifest, TFLite magic, hey_mira
  stock model untouched, whole-tree diff includes the 8 new paths).
- `build_image.py` validates the manifest against the files and the TFLite
  magic before patching; rootfs 466.78 MiB of 516 cap; two builds identical.
- Page harness 32/32 and compat scan 0 (unchanged .6 UI); helper test 17/17.
- Not verified on hardware: the classifiers' real detection rates/threshold
  behaviour with `oww_wake` on the Car Thing mic (needs the flash).


# portrait.8 (2026-12-21 UTC): voice helper starts, wake-word picker, Bluetooth grace, Power Grotesk

Target: `output/carthing-portrait-1.3.0-portrait.8.zip` (507,438,482 bytes),
SHA-256 `94dbda9415b06afa1b4ac1868c48f2a02325307a83db9a4e2bdc7448c4cb8ea2`,
rootfs SHA-256 `acffa98314bee415d0a8f0feee0de915743c636853a455e867f7674630a8d53d`.
Zip-level entries changed vs stock: the same 4 (`system_a.ext2`, `system_b.ext2`,
`logo.dump`, `meta.json`).

## 1. os3voice service actually starts (live finding)

`/etc/sv/os3voice/supervise -> /run/runit/supervise.os3voice` added to the
overlay (the missing symlink every stock service has, created upstream by
`40-services.sh`). Root is mounted ro, so without it `runsv` could not create
the link: `runsv os3voice: fatal: unable to open supervise/lock: file does not
exist`; `sv status os3voice` reported `unable to open supervise/ok`; the helper
never ran. `verify_image.py` now checks both symlinks.

## 2. Wake-word selection

- `overlay/etc/os3voice/voice.sh`: model resolution now `OS3VOICE_WAKE_MODEL`
  -> `$ROOT/wake.name` (plain id, validated against `$WAKE_DIR/<id>.tflite`,
  `hey_mira` = stock) -> `$ROOT/wake.tflite` -> `$MODELS/hey_mira.tflite`;
  the resolved path is logged in the `os3voice starting` line. `$WAKE_DIR` is
  `OS3VOICE_WAKE_DIR` (default `/etc/os3voice/wake`).
- New `overlay/etc/os3voice/www/cgi-bin/hotword` (0755): GET lists stock Hey
  Mira + manifest models (parsed from manifest.json, only files present) +
  current; `?set=<id>` validates and writes `$ROOT/wake.name.tmp` -> mv
  `$ROOT/wake.name`; returns `reboot_required:true`. Rejects unknown or
  path-like ids (400). CORS `*`, no-store, no request body.
- `/var/local/os3voice` is on `/var` = `/dev/data`, so `wake.name` survives a
  flash.
- The 7 installed models + stock hey_mira remain; nothing was removed.

## 3. Page: wake-word picker + reboot prompt

- OS3 card: new row **Wake word: <current>** (`#hw-open`, `#hw-current`); the
  voice hint follows the selected word (`Say "Jarvis" or tap Talk ...`).
- Picker sheet `#hw-overlay` lists models from `GET <VOICE_CTL>/hotword`,
  badges the current one, and on tap POSTs `?set=<id>` (simple request, no
  CORS preflight). Rows come from the manifest labels.
- Reboot prompt `#hw-reboot` shows after a successful save: "Wake word saved",
  "<word> is saved. It will be used the next time the Car Thing starts.",
  "The Car Thing does not reboot itself. Reboot it when you are ready - unplug
  its power, then plug it back in. Until then the previous wake word keeps
  listening." Got it / Close / Escape dismiss it. No reboot/restart request is
  ever sent.
- Escape order: reboot prompt -> picker -> Bluetooth sheet -> home. Wheel is
  ignored while the picker/prompt is open; swipe is blocked. Helper-down shows
  "Voice helper not running or not answering" (or a save failure).
- `window.__dash` gains openHotwords/closeHotwords/loadHotwords/pickHotword/
  hotwordSay/hotwordCurrent/closeRebootPrompt.

## 4. Bluetooth

- Page: closing the sheet no longer posts `/bluetooth/discover/off` at once.
  It keeps discoverable/pairable on for `BT_PAIR_GRACE_MS = 60000` ms (daemon
  timeout=0 so no re-post needed); reopening cancels the timer; Stop pairing
  posts off immediately. Rationale: live log showed a phone LE link dropped
  and `discoverable=false pairable=false` 1.4 s later; the daemon sets both
  from discover/off, which would refuse a mid-pair phone.
- Sheet copy: Mira's own guidance (Bluetooth tethering ON on the phone first,
  tap Mira, remove an old pairing first).
- No daemon binary change; no phone change. Device-side PAN path unchanged
  (`Network1` + `dhclient bnep0`; verified reachable live).

## 5. Power Grotesk + splash

- `ui/fonts/`: Inter-*.woff2 removed (4 files), `PowerGrotesk-Regular.otf`
  (38,496 B, copied from `splash/fonts/`) added; `style.css` has one
  `@font-face` (`format('opentype')`, weight 400; 500-700 synthesized) and
  body font-family `'Power Grotesk', ...`. `.os3-note code` keeps a monospace
  stack for the inline snippet. `index.html` unchanged for fonts.
- `splash/make_splash.py`: `ORANGE = #FF4D06`; "OS3" drawn in orange (Power
  Grotesk Regular), "Thing" unchanged (#1DB954, Figtree ExtraBold). Docstring
  records the hex source and the Spotify Mix licence finding.
- `splash/check_splash.py`: 19 checks; wordmark now orange + green, adds
  "'OS3' orange is rabbit.tech brand orange #FF4D06".
- Rebuilt: splash PNG/BMP/logo.dump (bootup_spotify CRC 19f62ec2 -> f1191532),
  `overlay/etc/weston/background.png`, `tests/screenshots/boot_splash.png`,
  `boot_splash_compare.png` (portrait.7 left, portrait.8 right).

## 6. Tests / docs / build

- `tests/run_page_tests.mjs`: 33 tests (new "hotword picker" with 53 checks;
  BT close-grace; Power Grotesk face + computed font-family for body, clock,
  eyebrow, mic button, input, sheet button + no Inter face). MIME `.otf`.
- `tests/voice_helper_test.sh`: 34 checks (default hey_mira; CGI hotword list/
  set/reject; helper loads jarvis.tflite on restart, not hey_mira).
- `build/verify_image.py`: UI tree 5 files incl. Power Grotesk only; 17 stock
  files removed (2 JS, 4 Inter, 11 Noto) + assets; new symlink check; font
  bundled + no Inter in CSS/HTML. 38/38.
- `build/tools/mirror_project.py`: adds the .8 zip/sha/changelog, the font and
  the three new screenshots.


# portrait.9 (2026-12-21 UTC): Bluetooth pairing survives a bluetoothd restart

Target: `output/carthing-portrait-1.3.0-portrait.9.zip` (507,438,764 bytes),
SHA-256 `e6cc5ab1f55b4088a6c0137b718417f9c004f1684d49934c3e1bf8738a3b1d5e`,
rootfs SHA-256 `b7f70417fbbec79b8feb434cbc28e754e42a711f0c1b649dcad12a7767e6f27a`.
Zip-level entries changed vs stock: the same 4 (`system_a.ext2`, `system_b.ext2`,
`logo.dump`, `meta.json`).

## Cause

Live paired capture, 2026-12-21 02:58 UTC. The Pixel 11's Classic address is
`B0:9C:B2:CE:36:33` (its LE link uses `8C:B8:7E:10:46:D0`). The phone connects,
shows the passkey prompt, and accepts it; `btmon` on the Car Thing shows its
controller answering the SSP confirmation immediately with
`User Confirmation Request Neg Reply`; bluetoothd then logs
`new_auth() No agent available` and `device_confirm_passkey: Operation not
permitted`. The daemon log has no `pairing confirmation requested` line for that
attempt. `bluetoothd` had restarted (process start about 12 minutes after the
daemon); the daemon's BlueZ agent is registered in bluetoothd's memory and was
never re-registered afterwards. PAN never starts; this is a failed bond,
not a profile/tether failure. Declining the phonebook prompt is unrelated.

## Fix

- `mira-daemon` (`patches/mira-daemon-bluez-agent-restart.patch`): `agent.register()`
  now owns RegisterAgent + RequestDefaultAgent; `Manager.watchBlueZAgent()` watches
  D-Bus `NameOwnerChanged` for `org.bluez` and re-registers the DisplayYesNo
  default agent when bluetoothd comes back.
- Rebuilt static linux/arm64 daemon: `overlay/usr/bin/go-librespot` (14,614,688
  bytes, SHA-256 `efda095482d3fc136251e679d6aac8fe9e4c87a9396be00be26039e527da62e6`).
  `/usr/sbin` is a symlink to `bin`, so the actual replaced stock path is
  `/usr/bin/go-librespot`; `/usr/sbin/go-librespot` still resolves to it.
- `build_image.py`: replaces stock binaries first (the bundled debugfs 1.44 `rm`
  cannot unlink through the `/usr/sbin` symlink) and pins the new binary mode/timestamps.
  `verify_image.py` includes the binary in the replaced list.

## Verification

- `verify_image.py`: 38/38, e2fsck clean, rootfs 466.57 MiB of 516, both slots equal.
- Rebuilt twice: identical zip SHA `e6cc5ab1...8a3b1d5e` and rootfs SHA.
- Existing `TestAgent*` unit tests compiled for arm64 and passed in a temporary
  binary run on the Car Thing (binary deleted afterwards).
- Not verified on hardware: flashing portrait.9 and a fresh phone pair after a
  real bluetoothd restart (no flash performed).


# portrait.10 (2026-12-21 UTC): Bluetooth tether after pairing; voice Spotify stays put; no OS3 text box

Target: `output/OS3Thing-1.3.0-portrait.10.zip` (507,438,943 bytes), SHA-256
`a9398c8c8f0593789c8f1e5e42e95dda0b43e84c1dfce1e30861a2637d0e4b41`, rootfs
SHA-256 `8b59c69091428e5d64313dfce27bb30c8f14f006a8e985600b410e011b3c1e8c`.
Zip-level entries changed vs stock: the same 4 (`system_a.ext2`,
`system_b.ext2`, `logo.dump`, `meta.json`). From portrait.9 onward the image is
named `OS3Thing-<version>.zip`; `.9` and earlier keep their old names.

## Bluetooth tether reads "Down" after pairing — cause and fix

Live on the Car Thing (`v1.3.0-portrait.9`), 2026-12-21 03:46 UTC, Pixel 11
paired + connected, Pixel Bluetooth tethering ON.

- Daemon log: `03:46:29 bluetooth: device paired:
  /org/bluez/hci0/dev_B0_9C_B2_CE_36_33`; no `device connected:` line for that
  device and no `ConnectNetwork` line; `/bluetooth/network` `{"up":false}`.
- `bluetoothctl info B0:9C:B2:CE:36:33`: Paired/Bonded, `Connected: yes`,
  `BREDR.Connected: no`, `LE.Connected: yes`, NAP UUID `00001116-...` present.
- Phone: `PanService` `mTetherOn: true`, `mPanDevices:` empty (nothing ever
  connected); phone is the NAP server, the Car Thing the PANU client.
- Probe: `dbus-send ... org.bluez.Network1.Connect string:nap` -> returned
  `bnep0`; `dhclient bnep0` leased `10.247.242.120/24` from `10.247.242.69`;
  the phone then listed PanService device `30:E3:D6:02:80:0D` and a `bt-pan`
  network. `POST /bluetooth/network/B0:9C:B2:CE:36:33` on the daemon did the
  same (`ConnectNetwork`, `dhclient started for bnep0`). So "nap" is the right
  BlueZ role argument (local PANU client, remote NAP), BlueZ registers the
  network profiles, and DHCP works.

Cause: `handleDeviceConnected` is the only place that started auto-PAN, and it
runs on the D-Bus `Connected` property signal. A freshly paired device is
created by BlueZ already connected (the pairing ACL is up before `Paired`
flips), so no `Connected=true` change arrives, the daemon only logs `device
paired`, and the tether never starts. (`handleDeviceConnected` also returned
early when the daemon was already online — e.g. over USB — for a different
device than the last PAN address.)

Fix (`overlay/usr/bin/go-librespot`, rebuilt; SHA-256
`edcfa972295627b28e4262076bb379ff153fe20559f85b75f2473620f15bee99`):

- `handleDevicePaired` now calls a shared `maybeAutoPan` (the same NAP-wait +
  `ConnectNetwork` path); `handleDeviceConnected` and the startup scan of
  already-connected paired devices call it too.
- The "already online, leave the network untouched" return is removed; the
  route arbiter still decides which default route wins. A different device
  that already carries a live PAN link still blocks takeover
  (`panTakeoverBlocked`, unit-tested).
- `patches/mira-daemon-bluetooth-tether-after-pair.patch` is the full diff vs
  upstream main (includes the portrait.9 agent-restart fix);
  `patches/mira-daemon-bluez-agent-restart.patch` stays for .9.
- No label change: the UI row already reads "Bluetooth tether" (Dolac typed
  the earlier "Blluetooth" typo himself).

## UI: voice Spotify commands stay on the current screen

`voiceDeliver` runs `voiceRunSpotify` before deciding a card switch. A matched
local Spotify command acts on the player and never calls `setCard('os3')`, for
every source (wake word, Talk button, KeyM hold, home dial); the transcript is
still sent to OS3 as `chat.message` and logged (`user.voice` + `Spotify: …`).
Non-Spotify transcripts keep the old behavior (wake/Talk/KeyM -> OS3 card;
home dial stays on home).

## UI: OS3 card text box removed

No keyboard on the Car Thing: `#os3-input`, `#os3-send`, `.os3-compose`
(markup, CSS, element map, click/keydown handlers) are removed. The quick
prompt chips, Talk button and voice paths stay; dial click on the OS3 card now
just refreshes/reconnects it. `os3Send()` remains the internal socket sender
and the `__dash` seam.

## Verification

- `verify_image.py`: 38/38, e2fsck clean, both slots equal, two builds same zip
  SHA `a9398c8c...7d0e4b41` and rootfs SHA.
- Page harness: 34/34 (Chromium 69, 480x800), including the new wake-word
  Spotify-no-switch test and no-text-input checks; compat scan PASS.
- Bluetooth unit tests compiled for linux/arm64 (existing + 4 new
  `TestPanTakeoverBlocked_*`), all PASS in a temporary binary on the Car Thing
  (deleted afterwards).
- Live device probes left no temp files; the phone was never modified.
- Not verified on hardware: flashing portrait.10 and a fresh pair with the
  tether coming up automatically.

---

# portrait.11 (2026-12-21 UTC): OS3 session handover (OS3 desktop app dependency)

Target: `output/OS3Thing-1.3.0-portrait.11.zip` (507,393,803 bytes), SHA-256
`bdb95a24c74d42abd84955bd7f69e7d27d5be131cc01d679a1a3858a11463224`, rootfs
`6fac2d7e07b8b8ca82717d7b4a3d3c854413f82a7bd487ff321696d278b76a9e`; rootfs used
466.61 MiB of 516 MiB.

## New rootfs files

- `/etc/os3voice/keywww/cgi-bin/os3key` (0755): OS3 session token intake CGI.
- `/etc/os3voice/keywww/os3.ps1` (0644): Windows PowerShell handover script.
- `/etc/os3voice/www/cgi-bin/os3key` (0755): wrapper so the helper httpd
  (127.0.0.1:8979) serves the same CGI to the page.
- `/etc/os3voice/keywww`, `/etc/os3voice/keywww/cgi-bin` directories.

## Changed

- `/etc/os3voice/voice.sh`: starts a second busybox httpd
  `-p 0.0.0.0:8980 -h /etc/os3voice/keywww` beside the loopback one (killed on
  exit with the first), so the USB-tethered computer can POST the token to
  `http://172.16.42.2:8980/cgi-bin/os3key`; only the keywww tree is served there
  (state/ptt/hotword stay loopback-only).
- `/etc/mira/ui/{app.js,index.html,style.css}`: session-token transport, Connect
  OS3 row + sheet, status texts, Shared socket handler; gateway path unchanged.
- `/etc/mira/version.txt`: `v1.3.0-portrait.11`.

## Behaviour

- `POST /cgi-bin/os3key` (body = OS3 access token) accepted only from
  172.16.42.1 (USB tether host) or loopback; the CGI validates the JWT shape,
  does `POST https://os3.rabbit.tech/session-directory/route` with the token on
  curl's stdin config, stores token + `wss://os3-<instanceId>.rabbit.tech/ws`
  in `/var/local/os3voice/os3session` (0600, on /dev/data). The status JSON never
  includes the token; `?token=1` and `?route=1` are loopback-only.
- Page (no `OS3_GATEWAY_KEY`): reads `<VOICE_CTL>/os3key`, then `?token=1`
  (loopback), connects to the stored wss URL, `init` without channel/sessionId,
  `chat.message` without clientMessageId; renders `role:"agent"` `chat.message`,
  ignores `chat.message_draft`. JWT exp in the past -> `Token expired`; no token
  -> `Not connected`; note and Connect OS3 sheet name the handover step.
- Connect OS3 sheet shows `powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"`
  and polls the helper every 1.5 s; connects when the token arrives.
- Handover script (Windows PowerShell 5.1+): reads the running OS3 desktop app's
  `os3_session` cookie read-only via `winsqlite3.dll`, calls
  `https://os3.rabbit.tech/api/auth/token`, POSTs the token to the device. No
  renewal exists (same 7-day token, no Set-Cookie); re-run on expiry.

## Verification

- `verify_image.py`: 38/38 PASS; e2fsck clean; both slots identical; two builds
  identical (zip SHA `bdb95a24...63224`, rootfs `6fac2d7e...76a9e`).
- Page harness: 38/38 (5 OS3 tests: gateway unchanged, session transport, connect
  flow, route fallback, expired token); compat scan PASS.
- Voice helper test: 49/49 (os3key CGI cases).
- Live: real handover one-liner on Luminox against the Car Thing (portrait.9, temp
  /tmp deployment) stored the token and route; Chromium 69 page reached init_ack
  and received a real agent reply to one `ping`. Not flashed.

## 1.3.0-portrait.12 - OS3 reply latency, OS3 dialog controls, mascot variants

Image: `OS3Thing-1.3.0-portrait.12.zip` (507,355,311 bytes), SHA-256
`89ab5c4d4e2b9c6a8ac58e9aebe09dafd11e90f4a0c32722c63b0b6c90e0a14c`;
rootfs (both slots) `80163824d9e6271c84b5bb8c42fd253b157a4246186718f8deeca77b963747b2`;
466.63 MiB used of 516 (49.37 free). Only `ui/` and the version strings changed
(`meta.json`, `/etc/mira/version.txt`); no overlay/helper/CGI change.

Measured on the real OS3 socket with real Chromium 69 headless 480x800 (3
marked probe turns per page, old portrait.11 UI vs new UI):

| Stage (ms) | before | after |
| --- | ---: | ---: |
| helper transcript publish -> page sends `chat.message` | 3 / 43 / 377 | 83 / 101 / 115 |
| send -> `conversation.processing` | 46 / 48 / 53 | 53 / 54 / 92 |
| send -> first `chat.message_draft` | 1316 / 1603 / 3321 | 1178 / 1188 / 1389 |
| send -> final agent `chat.message` | 1375 / 1674 / 3373 | 1251 / 1269 / 1444 |
| draft -> final on the wire | 52 / 59 / 71 | 55 / 63 / 91 |
| frame arrival -> DOM | final 0-1 | draft 0-2, final 1-9 |

- `ui/app.js`: voice-helper state poll is 400 ms while idle and
  `VOICE_POLL_ACTIVE_MS` = 120 ms while listening/transcribing (chained
  `setTimeout`, not `setInterval`), so a finished transcript is sent within
  ~115 ms instead of waiting up to ~377 ms. One socket, one `init`, one
  `chat.message` per transcript (unchanged; verified).
- `ui/app.js` + `ui/style.css`: `chat.message_draft` renders live in one
  `.os3-msg.agent.draft` bubble keyed by `messageId`; first draft paints
  immediately, later updates throttled to `OS3_DRAFT_RENDER_MS` = 80 ms; the
  final agent `chat.message` replaces the same bubble in place. `state.os3.replyPending`
  is true from send through processing/drafts until final/idle/error/close and
  drives the mascot's nerd glasses. On the real turn OS3 sent one draft ~55-91 ms
  before the final reply, so text shows ~40-60 ms earlier; the OS3 model turn
  (1.2-1.9 s for an "ok" probe; more for real answers) is the bulk and is not
  device-controlled. No change to the `oww_wake` ~1.3 s feature window / 0.7 s
  silence endpoint.
- OS3 dialog: dial wheel on the OS3 card scrolls `#os3-log` (clamped 24-96 px
  per `deltaX` event; clockwise = down) and never changes cards; swipes on the
  OS3 card also stay; Back (`Escape`) is the way off. Dial press (`Enter`) on
  the OS3 card uses the same voice path as home: starts listening, second press
  cancels; helper silence endpoint ends it and publishes the transcript. Other
  cards' dial/Enter unchanged.
- Touch scroll: `#os3-log` is `overflow-y:auto`, `touch-action:pan-y`,
  `-webkit-overflow-scrolling:touch`, and `wireOs3LogDrag()` also scrolls it by
  pointer/mouse drag (the device delivers touches as pointer/mouse events).
  `swipeBlocked()` excludes `#os3-log`; short logs sit at the bottom via
  `:first-child { margin-top:auto }`; new messages keep the log pinned only if
  already near the bottom.
- Mascot variants (inline SVG inside `.bunny-body`): `.mascot-headset` shows on
  `#bunny.is-playing` (whenever `state.track.isPlaying`, any card) with a
  `mascotDance` 0.92 s bounce/sway/tilt and faster ears; `.mascot-glasses` shows
  on `#bunny.is-replying` (OS3 reply in flight). `#bunny-pulses` remains the last
  SVG child and stayed topmost at .12 (portrait.13 moved it before `.bunny-hop`,
  painted behind the rabbit); veil/screensaver pauses all mascot animations.
  `prefers-reduced-motion` is Chrome 74+ and still cannot be used on Chromium 69.

Verify: `verify_image.py` 38/38, e2fsck clean, both slots equal, two builds
identical; page harness 42/42; compat scan PASS; voice helper 49/49. Screenshots:
`tests/screenshots/mascot_playing.png`, `mascot_replying.png`,
`mascot_replying_listening.png`, `os3_session.png`. Not flashed.



## 1.3.0-portrait.13 - mascot variants scrapped; pulses behind the rabbit

Image: `OS3Thing-1.3.0-portrait.13.zip` (507,389,331 bytes), SHA-256
`a0c988dda28a7084ce5797ba13f30c1a30d4d0403bbd10acb07b911a15cc9b3a`;
rootfs (both slots) `277a982bffc8c24a418e1767b413c5a973ee24186b366264b1fcd460e87f7468`.
Only `ui/` and the version strings changed (`meta.json`, `/etc/mira/version.txt`).

- `ui/index.html`, `ui/style.css`, `ui/app.js`: removed the portrait.12
  mascot variants entirely (`.mascot-headset` / `.mascot-glasses` SVG
  groups, their CSS rules, `mascotDance` keyframes, `#bunny.is-playing` /
  `#bunny.is-replying` toggles, and `state.os3.replyPending` with its
  processing/idle/error/close writes). The rabbit is back to the single idle
  artwork with hop/sway, ear wag, the portrait.5 face strokes, and the
  listening speed-up.
- Listening pulses: `#bunny-pulses` moved before `.bunny-hop` in
  `#bunny-svg` so the rings paint behind the rabbit; `pulseRing` max scale
  3.6 -> 5.5 so they still show clearly around its silhouette.
  `tests/screenshots/home_listening.png` re-rendered; the old
  `mascot_*.png` screenshots were removed.
- `tests/run_page_tests.mjs`: removed the two mascot-variant tests; the home
  dial voice test now asserts the pulse layer comes before the rabbit and counts
  rendered accent pixels at 480x800. 40/40 PASS.
- `build/build_image.py`, `build/verify_image.py`,
  `overlay/etc/mira/version.txt`: 1.3.0-portrait.13. `verify_image.py`
  38/38, two builds identical, compat scan PASS, voice helper 49/49.


## 1.3.0-portrait.14 - home toggles, Like hearts, themed OS3 scrollbar, OS3 swipe, card transitions

Image: `OS3Thing-1.3.0-portrait.14.zip` (507,355,471 bytes), SHA-256
`2866dc5647be5a242cb75e7ee0dd01d8bd4a3d1a0b7941524fdc326cd90f7ee3`;
rootfs (both slots) `1eebdd87064d3f86f6a9446e86b4b5b5deb95fdbbd3b42e93a0ed1814576680b`.
Only `ui/` and the version strings changed (`meta.json`, `/etc/mira/version.txt`).

- `ui/index.html`: the home temperature is a `button#weather-unit.w-temp-btn`
  around `#weather-temp`; the clock is a `button#clock-toggle.clock-btn`
  around `span#clock-time`; `#home-heart` added at the end of `#home-np-strip`;
  `#np-heart` added to the playing-card transport; home hint updated.
- `ui/style.css`: `.w-temp-btn` (>= 88 x 44 px hit box), `.clock-btn`,
  `.clock-ampm` (0.34em), `.heart-btn`/`.heart-home`/`.heart-np` (outline vs
  filled `.is-liked`, dimmed `.is-unknown`), `#clock-time` `font-weight: 400`
  (was 700 synthetic; the bundled Power Grotesk is Regular only); `.os3-log`
  themed scrollbar (`::-webkit-scrollbar` 6 px, trace `var(--line)`, rounded
  accent thumb 0.55 / 0.8 hover / full accent active, plus `scrollbar-width:
  thin` and `scrollbar-color` for Firefox); `cardEnterNext`/`cardEnterPrev`
  keyframes + `.card.is-enter-next`/`.is-enter-prev` and the
  `body.is-veiled` pause rule.
- `ui/app.js`: `TEMP_UNIT_KEY`/`CLOCK_24H_KEY`/`CARD_TRANSITION_MS`;
  `formatTemp`/`toggleTempUnit` (open-meteo °C -> °F default; status row
  follows), `clockMarkup`/`toggleClockFormat` (screensaver follows);
  `syncSaved`/`fetchSaved`/`toggleSaved`/`renderHearts` against
  `GET/POST /player/saved` with a read-back after each POST, per-track read on
  track change, home heart hidden when no track is loaded; `swipeBlocked()`
  no longer blocks `#os3-log`, `swipeEnd()` no longer returns early on the OS3
  card, `wireOs3LogDrag()` locks an axis after 6 px; `setCard()` computes the
  direction and calls `playCardIntro()` (220 ms class, cleaned up by timer);
  `window.__dash` exposes the new toggles/heart helpers.
- `tests/run_page_tests.mjs`: mock `/player/saved` GET/POST (`st.saved`,
  `st.savedDown`); Chrome launched without `--hide-scrollbars`; `shot()` waits
  for a card transition unless `settle:false`; `touchTap` and `diffPngFrac`
  helpers; new tests for the temperature toggle, clock toggle + clock weight
  (400) and neighbouring weights, transitions (class, animation name, 220 ms,
  dial, veil pause, paused mid-flight frame diff), heart (unliked/liked, POST
  body, read-back, paused visible, track change, stopped hidden); the OS3
  dialog test now asserts the scrollbar CSS rules + painted thumb (accent
  pixels in the 6 px column of `os3_scrollbar.png`) and horizontal swipe vs
  vertical drag. 44/44 PASS.
- `build/build_image.py`, `build/verify_image.py`,
  `overlay/etc/mira/version.txt`, `build/tools/mirror_project.py` (portrait.14
  zip/sha/changelog + the new screenshots): 1.3.0-portrait.14. `verify_image.py`
  38/38, two builds identical, compat scan PASS, voice helper 49/49.
- Screenshots added: `home_temp_f/c`, `home_clock_24h/12h`,
  `home_heart_unliked/liked/paused/hidden`, `playing_heart_unliked/liked`,
  `os3_scrollbar`, `transition_frame`, `transition_settled`.

## 1.3.0-portrait.15 - stable OS3 session connection (stale route re-resolved, no status flapping)

Image: `OS3Thing-1.3.0-portrait.15.zip` (507,323,191 bytes), SHA-256
`3737c7b0a8d83b44c561d9ce25bd3937b5c2c1771b11220435201afb806e4711`;
rootfs (both slots) `c00fef60a91dc977278ee9c5760456e7653c8c72bb0def388cce4d3616eafe9e`;
two consecutive builds identical. Not flashed.

- Live evidence (device on portrait.14, read-only SSH + CDP): stored ws
  `wss://os3-c05207cc1da7f9b9ca8977e3a65ce363.rabbit.tech/ws` answered the
  WebSocket upgrade `503 Service Unavailable` (`istio-envoy`); token exp was
  4.02 days ahead. Current route via POST /session-directory/route: instance
  `73b7097180b2c1b2b42c7b99174198d4`; init-only probe on that URL got
  `init_ack` in 0.11 s. Old UI: failed attempt -> `Disconnected` and the 1.5 s
  sheet poll reconnected -> `Token received. Connecting to OS3...` in a loop.
- Fix: steady `Reconnecting...` state (sheet `Reconnecting to OS3...`); retry
  backoff 2 s -> 30 s; helper `?route=1` before each retry (4 s throttle);
  sheet poll respects backoff; helper 503/empty/truncated replies ignored (3 in
  a row only flags helper; live socket never closed); 30 s watchdog for exp +
  dropped socket; reconnect runs with any card showing.
- Tests: page harness 48/48 (4 new: stale-route 503 -> reconnect with no
  Disconnected; helper errors keep Connected + same socket; dropped socket
  Reconnecting... -> Connected; helper down debounced 3 reads then recovers).
  Voice helper 49/49, compat PASS, verify_image 38/38.



---

Note (2026-12-24): the text above through `1.3.0-portrait.15` is the original
cumulative history, restored verbatim from GitHub `Dolac84/OS3Thing` main
commit `c528d052c9` (the last committed version). The `1.3.0-portrait.16`-
`1.3.0-portrait.23` sections below were rebuilt on 2026-12-24 from the
surviving per-build changelogs `output/CHANGELOG-1.3.0-portrait.<n>.md`:
each section is that build's changelog verbatim, with headings demoted one
level to fit this file.

## 1.3.0-portrait.16 - clock AM/PM fix; playing-card pages, Settings sheet, panel backlight

Image: `OS3Thing-1.3.0-portrait.16.zip` (507,311,513 bytes)
SHA-256: `d224195f1dbb3ee60967440d7735ea2de8108aba9688eb14427f9d4e1f7162a1`
Rootfs (system_a = system_b): `7f0b4c075d4952cf6da739d2a2a13e6d4fe21818ef9f9014cd2c407d9e510ece`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes.

### Clock fix: 12-hour AM/PM no longer drops below the time

Reported from the portrait.14 photo: in 12-hour mode the AM/PM appeared way
below the time and pushed the status card behind the rabbit.

- Cause: the AM/PM was an inline span inside the shrink-wrapped clock button.
  With a two-digit 12-hour hour (`12:39 AM`) the line needed ~432 px but the
  button's content box is 392 px, so the browser wrapped `AM` onto a second
  line. The clock line grew from 145 px to 290 px and the button from 165 px to
  310 px, pushing the seconds line, the weather/sunrise/sunset strip, the
  rabbit, the now-playing strip and the hint down.
- Fix: `.clock-ampm` is now absolutely positioned at the right edge of
  `#clock-time` (`left: 100%`, `bottom: 0`, 4 px gap, 0.28em, line-height 1)
  and `#clock-time` / `#screensaver-time` are `white-space: nowrap;
  position: relative`. The suffix adds no width or height and never wraps; the
  numerals stay where 24-hour mode puts them, the clock box keeps the 24-hour
  height, and nothing below it moves. The screensaver clock follows the same
  format (`screensaver_12h.png`).

### Also in this build

The shared working tree at build time already carried the next UI batch, so it
is included and tested here:

- **Playing card pages**: the playing card is vertically paged — page 0 album
  art + transport + heart, page 1 live lyrics (full synced list), page 2
  playlists (`GET /library/playlists?limit=500`, tap a row -> `POST
  /player/play {"uri"}`, Refresh, honest unavailable state). Swipe up/down
  changes page with a 220 ms slide+fade; a horizontal swipe still changes
  cards; the dial scrolls the lists on pages 1 and 2. The separate lyrics card
  is gone (`CARDS` = home, playing, status, os3).
- **Settings sheet**: holding Back (`Escape`) for 600 ms opens Settings
  (Bluetooth, Wake word, Connect OS3). A short Back press keeps its old
  action; swipe, dial and presets never open it.
- **Panel backlight**: the veil (power-button tap) POSTs
  `/cgi-bin/backlight?state=off` and wake POSTs `state=on`; the new CGI saves
  the brightness once, writes 0, and restores the saved level (clamped to
  max_brightness); the screensaver stays lit; a missing helper/device is
  ignored.
- **Licence/attribution**: `LICENSE-MIRA`, `NOTICE` and the README licence
  section (project docs, not shipped in `/etc/mira/ui`).

### Verification

- Two consecutive builds identical: zip SHA `d224195f...7162a1`, rootfs
  `7f0b4c07...d9e510ece`.
- `verify_image.py`: 38/38 PASS; e2fsck clean; 466.7 MiB of 516; both slots
  equal; overlay 10 files @0755; UI tree 5 files; version `v1.3.0-portrait.16`.
- Page harness (Chromium 69 headless, 480x800): 53/53 PASS. The new clock-layout
  test (60 checks) uses 12:39 AM and asserts: `.clock-ampm` box inside the
  `#clock-time` box, same line, right edge <= 480 px; clock line 145 px and
  button 165 px identical to 24-hour mode; `.clock-sub`, `.sky-strip`,
  `#bunny`, `#home-np-strip`, `#home-hint` top/bottom identical within 1 px
  between 24-hour and 12-hour; screensaver 12-hour clock one 132 px line
  centred 334..466 with the suffix inside and within 480 px.
- Screenshots re-rendered at 12:39: `home_clock_24h.png`, `home_clock_12h.png`,
  `screensaver_12h.png` (tests/screenshots, mirrored).
- Chrome 69 compat scan: PASS. Voice helper: 56/56 PASS. Splash: 19/19 PASS.
- Not verified on hardware: flashing portrait.16; the 12-hour clock, paged
  playing card, Settings sheet and panel backlight on the real panel; real
  `/cgi-bin/backlight` sysfs writes, real `/library/playlists` / `/player/play`
  and the real Spotify/OS3 flows.

## 1.3.0-portrait.17 - vertical playing-card pages (album art + controls, lyrics, playlists); Settings behind Back hold; panel backlight

Image: `OS3Thing-1.3.0-portrait.17.zip` (507,311,077 bytes)
SHA-256: `d7bd338d4cbc7e70889572ac9aba6ffe05bef9fd62d6f9e51aaed38ec1a68e17`
Rootfs (system_a = system_b): `cb3a6069ef39957306c3078d8473e5d1e826ad96c4e3464c9a20dcc7aed9f8b4`
Rootfs used: 466.7 MiB of 516 MiB (49.3 MiB free). Not flashed.
Two consecutive builds produced identical bytes. `verify_image.py`: 38/38 PASS,
e2fsck clean.

Built after `1.3.0-portrait.16` (the 12-hour clock placement build), which had
already been built from the same shared tree; .17 is the next version and
carries this feature batch with its own documentation and verification.

### Spotify / playing card: vertical pages (album art + controls, lyrics, playlists)

- The playing card is now three vertical pages (`#np-pages`, dots
  `#np-page-dots`): **page 0** album art + progress + transport + heart (as
  before), **page 1** live lyrics, **page 2** playlists.
- **Swipe up/down** on the playing card moves between the pages (clamped at
  the ends; axis locked after 6 px so a horizontal swipe still changes cards).
  The page change plays the same 220 ms slide + fade as the card change
  (`npPageNext` from below / `npPagePrev` from above, opacity 0.55 -> 1,
  28 px, same cubic-bezier), skipped/paused under the veil/screensaver.
- **Dial wheel** on the playing card scrolls the current page's list (lyrics on
  page 1, playlists on page 2) with the same 24..96 px step and direction as
  the OS3 dialog; it no longer changes cards there. Dial press keeps its
  meaning (play/pause on the playing card).
- **Lyrics moved**: the separate `lyrics` card is removed (`CARDS` is now
  home, playing, status, os3; the nav dots and presets follow) and the old
  3-line snippet on the playing card is gone. Page 1 shows the full synced
  lyric list: current line highlighted and centred, auto-scrolled when the
  line advances or when the page is shown, with "Finding lyrics...",
  "No lyrics for this track" and "Nothing playing" states. Source unchanged:
  `GET /lyrics/<track_id>?track=&artist=&album=&duration=` on the daemon
  (verified live: 200 LINE_SYNCED with a real track id).

### Playlists page

- Loads the user's playlists from the daemon: `GET /library/playlists?limit=500`
  -> `{items:[{uri,name,owner,image_url,track_count}], total, next_offset}`
  (verified live on the device daemon: 200, 103 playlists, 49 in the default
  first page). Fetched once at app start, kept in memory, re-fetched by the
  **Refresh** button.
- Tapping a row POSTs `/player/play` `{"uri": "<playlist uri>"}` (the daemon's
  `/player/play` takes `{"uri"}`; playlist URIs are context URIs in
  go-librespot). Rows are plain divs so a vertical swipe starting on a row
  still changes page.
- Empty list: placeholder rows + "No playlists found". Fetch failure: the
  page stays in the swipe order and shows "Playlists unavailable
  (player exposes no playlist list)".
- Text rows only (no remote thumbnail images) to keep the 512 MB device light.

### Settings behind a long press of Back

- Holding Back (`Escape`, the button left of the dial) for 600 ms opens the
  new `#settings-overlay` sheet: Bluetooth (pair/manage), Wake word, Connect
  OS3. The hold timer runs on keydown, so it opens even if the device never
  sends the keyup; keydown repeats are ignored and a fired hold never also
  runs the short-press action.
- Short Back keeps its old job: close the reboot prompt / Settings / wake-word
  picker / Bluetooth sheet / Connect OS3 sheet, else go Home.
- Settings is not a card: no nav dot, not in `CARDS`, never reachable by
  swipe, dial or the 1-4 presets. The old direct tap entries on the cards
  (`#bt-open` on Status, `#hw-open` and `#os3-conn` on OS3) are removed.
- Home hint updated to "Dial - swipe - 1-4 - Hold back = settings - Press dial
  to talk".

### Panel backlight off with the power-button veil

- The veil (KeyM tap) now POSTs `/cgi-bin/backlight?state=off` to the voice
  helper and any wake POSTs `state=on`. The screensaver (big clock) stays lit.
- New rootfs CGI `etc/os3voice/www/cgi-bin/backlight` (0755, served by the
  root-run voice helper's busybox httpd on 127.0.0.1:8979): finds a writable
  `/sys/class/backlight/*/brightness`, saves the current level once in
  `/var/local/os3voice/backlight.saved`, writes 0; `state=on` restores the
  saved level (clamped to `max_brightness`) and clears the saved file; GET
  reports device/brightness; 503 when no writable backlight exists. A repeated
  "off" never overwrites the saved level with 0. The page ignores failures.
- No udev/permission change was needed: the helper service runs as root.

### Also in this build

- 12-hour clock AM/PM placement fix (from portrait.16): suffix absolutely
  positioned at the right edge of `#clock-time`, never wraps.
- Removed CSS: the old playing-card lyric snippet and the separate lyrics card.

### Verification

- Two consecutive builds identical: zip SHA `d7bd338d...a68e17`, rootfs
  `cb3a6069...d9f8b4`.
- `verify_image.py`: 38/38 PASS; e2fsck clean; 466.7 MiB of 516; both slots
  equal; overlay 10 files @0755 (now 5 CGI scripts); UI tree 5 files; version
  `v1.3.0-portrait.17`.
- Page harness (Chromium 69 headless, 480x800): 53/53 PASS. New/updated tests:
  playing-card vertical pages (0 -> 1 -> 2 and back, axis lock, page dots,
  dial scroll on lyrics and playlists, horizontal swipe still changes card),
  lyrics highlight + auto-advance + auto-scroll, playlists list/tap
  `/player/play`/refresh/empty/placeholder/unavailable, vertical page
  transition (class, keyframes, 220 ms, direction, paused under veil,
  mid-flight screenshot), Settings long-press Back (short press unchanged,
  timer without keyup, no swipe/dial/preset route), backlight veil off/wake
  on/screensaver stays lit.
- Chrome 69 compat scan: PASS. Voice helper: 56/56 PASS (7 new backlight CGI
  checks). Splash 19/19.
- Screenshots (`tests/screenshots/`): `playing.png` (page 0),
  `playing_lyrics.png`, `playing_lyrics_empty.png`, `playing_playlists.png`,
  `playing_playlists_unavailable.png`, `settings.png`,
  `page_transition_frame.png`, `page_transition_settled.png`.
- Not verified on hardware: flashing portrait.17; vertical swipes, page
  transitions, lyrics/playlists pages, Settings long press and the panel
  backlight on the real Car Thing. The live daemon was probed read-only over
  the tether (`/library/playlists`, `/lyrics/...`, `/observer/status`,
  `/status`); `/player/play` with a playlist URI and the real sysfs backlight
  writes were not exercised on the device.

## 1.3.0-portrait.18 - performance / code-structure pass: 8 plain scripts, one coalesced poll loop

Image: `OS3Thing-1.3.0-portrait.18.zip` (507,247,903 bytes)
SHA-256: `e5b09318b560c0d285fae0cfbac47aa99413447cbeeb4efcddec66b2644f23d8`
Rootfs (system_a = system_b): `b4659c0044d7de7d99a192e7e29285247aa658e6aa8d94c80afc404fcf2ad34b`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes. `verify_image.py`: 38/38 PASS, e2fsck clean.

Performance / code-structure pass on the dashboard page only (no Chromium,
daemon, rootfs base or helper changes). Everything from .17 is unchanged in
behaviour; the differences are in how `ui/` is organised and timed.

### Page split: one 3,378-line app.js -> 8 plain scripts

Chromium 69, no bundler, no ES modules. `ui/index.html` loads them in order;
each is an IIFE that takes a shared namespace (`window.__ct`):

| Part | File | Lines | Content |
| --- | --- | --- | --- |
| 1 | `app-core.js` | 527 | config knobs, test seams, state, DOM refs, helpers, poll loop, sun, fallback art |
| 2 | `app-data.js` | 609 | weather, observer/lyrics polling, playlists, Spotify intent router |
| 3 | `app-render.js` | 613 | render functions (clock, weather, hearts, home, playing pages, status, overlays) |
| 4 | `app-sheets.js` | 380 | Bluetooth sheet, wake-word picker, settings sheet |
| 5 | `app-os3.js` | 657 | OS3 terminal (gateway + session socket, reconnect/backoff, Connect sheet, card render) |
| 6 | `app-voice.js` | 176 | voice helper poll, transcript delivery, `renderAll`, 250 ms tick |
| 7 | `app-input.js` | 598 | card switching, dial/key input, swipe, dialog drag, `wireInput` |
| 8 | `app-main.js` | 115 | `init`, poll-loop registration, `window.__dash` test seam |

Values/functions from an earlier part are aliased once at the top of the later
part (`var el = CT.el;`); the 10 calls that run forward into a later part go
through `CT.<name>` at call time (`renderAll`, `renderStatus`, `syncSaved`, ...
from `app-data.js`; `closeOs3Connect` from `app-sheets.js`; `setCard` from
`app-voice.js`). `os3Ws` lives on `CT` as a live binding because the socket is
opened and dropped in `app-os3.js` and read in `app-voice.js`. The old
`ui/app.js` is gone.

### One coalesced poll loop

The 8 periodic timers (250 ms render tick, 1.5 s `/observer/status`, 5 s
Bluetooth/auth, 1.5 s Bluetooth-sheet poll, 3 s pairing re-post, 10 min weather,
400 ms / 120 ms helper `/state`, 30 s OS3 watchdog, 1.5 s Connect OS3 sheet
poll) are now jobs of one `setTimeout` that sleeps until the nearest job is due
(`loopAdd` / `loopNudge` / `loopStart` in `app-core.js`). Every job keeps its
own cadence; opening a sheet nudges its job. The 120 ms listening cadence, the
reconnect backoff (2 s -> 30 s), the 4 s route-lookup throttle and the helper
failure debounce are byte-for-byte the .15/.17 rules. One-shot timers
(reconnect retry, helper re-read, card/page intro, arm-to-forget) stay
one-shot.

### Dead code removed

- `SWIPE_SLOP_PX` (unused constant).
- `state.os3.keyState === 'loading'` branches (`Checking...`) - that state was
  never assigned.
- `el.os3ConnRow` reference (the element was removed in .17).
- `state.voice.text` / `state.voice.source` (written, never read).
- Unused `ELEMENT_IDS` entries `np-empty`, `np-pages`, `np-page-dots`.
- Retired CSS: `.hotword-pick`, `.hotword-chev`, `.os3-hotword`,
  `.os3-hotword-cap`, `.section-label-row`.
- The Bluetooth paired-device click handler moved next to the sheet code
  (`onBtKnownClick`), so the sheet owns its own state.

Checked and kept on purpose:
- The portrait.12/13 mascot toggles (`#bunny.is-playing`, `is-replying`,
  `replyPending`) were already removed in .13 - nothing left to delete; a new
  test pins that they stay gone. (`is-playing` on `#home-np-strip` and
  `#np-play` is a live state, not the mascot leftover.)
- The legacy gateway-key transport (`OS3_GATEWAY_KEY` / `?os3key=`) is a
  documented test seam, still exercised by the harness's gateway tests, and
  still wins when a key is set, so it stays.

### Measured (Chromium 69 headless, 480x800, 3 loads each)

| Metric | .17 (one app.js) | .18 (8 parts + one loop) |
| --- | --- | --- |
| DOMContentLoaded | 20-22 ms | 20-30 ms |
| load event | 22-25 ms | 21-33 ms |
| first paint | 52-55 ms | 30-66 ms |
| DOM nodes (idle home) | 404 | 413 (+8 script elements) |
| JS heap (CDP `JSHeapUsedSize`) | 5.10 MB | 5.08 MB |
| card switch (20 averaged) | 1.15 ms | 1.0 ms |
| idle main-thread task / 5 s | 234 ms | 230 ms (JS script 3 ms -> 0 ms) |
| HTTP req/min idle | 247.8 | 248.0 |
| HTTP req/min listening | 592.0 | 599.9 |
| HTTP req/min playing | 248.0 | 248.0 |
| HTTP req/min connected to OS3 | 247.9 | 247.8 |

Breakdown per minute (unchanged): observer 40, Bluetooth + auth 60, helper
state 148 idle / 500 listening. Load time, heap and card-switch cost are the
same within noise. Lazy card rendering and render micro-optimisation were
skipped: JS script time is ~0-3 ms per 5 s idle, so the saving is not
measurable and it would only add state.

### Verification

- Two consecutive builds identical: zip SHA `e5b09318...644f23d8`, rootfs
  `b4659c00...cf2ad34b`; `verify_image.py` 38/38 PASS (UI tree = 11 top-level
  files + Power Grotesk font), e2fsck clean.
- Page harness: 56/56 PASS (53 before + 3 new):
  - `structure`: 8 plain scripts in order, no ES modules, retired CSS rules
    and markup absent, no `is-replying` / `replyPending` / mascot `is-playing`
    in scripts or CSS, `#bunny` takes only `is-listening` while listening and
    no retired toggle while playing.
  - `polls`: 9 s windows - idle 180..330 req/min with observer 30..52 and
    helper 120..190; listening helper 420..560, total 450..760.
  - `perf`: DOMContentLoaded < 600 ms, load < 900 ms, DOM nodes 350..480,
    20-switch average < 25 ms.
- Chrome 69 compat scan PASS (10 files scanned: 8 parts, index.html,
  style.css). Voice helper 56/56. Splash 19/19.
- Not verified on hardware: flashing .18; the real page on the Car Thing
  (8 script requests over localhost, the single poll loop on the device's
  Chromium). Nothing on the device was changed or flashed.

## 1.3.0-portrait.19 - playing-card page indicators, dial paging, touch scroll, status in Settings, heart fix

Image: `OS3Thing-1.3.0-portrait.19.zip` (507,255,613 bytes)
SHA-256: `aa76d1100b96e5040beddb60d9bb882edb6c372ae9ab2702c807f3cd89a49c3b`
Rootfs (system_a = system_b): `5550b683826c1527b02666865b01d5197a9ef03396662a4cf89e89a02e004f66`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes. `verify_image.py`: 38/38 PASS, e2fsck clean.

UI-only pass on `ui/` (no Chromium, daemon, rootfs base or helper changes).

### 1. Playing-card page indicators: vertical column, right edge, centred

- `#np-page-dots` is now `flex-direction: column` at `right: 14px; top: 50%;
  translateY(-50%)` (midpoint y = 400 on the 480x800 panel), `pointer-events:
  none`, dark glow behind each dot and brighter inactive dots for legibility
  over all three pages. The active dot is a vertical pill (6 x 16 px).
- Only on the playing card. The main card nav dots (`#nav`: home / playing /
  os3) stay exactly as they were: horizontal, bottom-left, above the dial dead
  band. The old bottom-right placement is gone.
- Harness: `layout: playing-card page dots ...` checks column direction, order
  0->1->2 on one x axis, right edge gap 8..24 px, vertical centre at 400, not
  bottom-right, inactive alpha, active pill, follows page 1, hidden on home.

### 2. Vertical page swipe wraps

- Page swipe on page 0 wraps: swipe down on page 0 -> page 2 (`is-page-prev`,
  from above), swipe up on page 2 -> page 0 (`is-page-next`, from below):
  same 220 ms slide+fade as the card transition, `npPagePrev` / `npPageNext`.
  `setNpPage` wraps modulo 3 instead of clamping.
- Harness: wrap both ways with class/keyframe/duration assertions.

### 3. Dial steps the playing-card pages

- Dial on the playing card now changes page instead of scrolling: clockwise
  (`deltaX < 0`) = next page, counter-clockwise = previous, wrapping 0 -> 1 ->
  2 -> 0 and back, with the card dial's 55 ms / 140 ms reversal debounce and
  the page transition on the incoming page. Left/right swipe still changes
  main cards; dial press keeps its meaning; OS3 dial still scrolls the dialog.
- Harness: dial 0->1 (animation class/keyframe/220 ms), 1->2, 2->0, 0->2, 2->1,
  1->0, debounce drop, and card stays playing.

### 4. Touch scroll on lyrics and playlists; lyrics wait for release

- Vertical touch/mouse drag on page 1 scrolls the lyric lines; on page 2 it
  scrolls the playlist list. Neither changes page; horizontal swipe still
  changes card.
- Lyrics auto-centre (`scrollLyricToCurrent`) is suppressed while a touch is
  down on the lyrics page (`setLyricsHold`): a line advance while reading ahead
  does not yank the list. On release (`endLyricsHold`) it smooth-scrolls back
  to the matched line (`scrollTo({top, behavior:'smooth'})`, direct fallback).
- Harness: held drag scrolls; line advances to row 4 while held and scrollTop
  stays put; release re-centres on the matched line; CDP touch drag scrolls
  and does not page; playlist list drag scroll down/up; dial on playlists
  pages instead of scrolling.

### 5. Status moved into Settings

- `CARDS = ['home', 'playing', 'os3']`; status card markup removed, no status
  nav dot. Presets: **Digit1 home, Digit2 playing, Digit3 os3, Digit4 unused**
  (auto-repeat ignored). Hints and docs say 1-3. Enter no longer refreshes a
  status card.
- The status content (Connection, Bluetooth devices, Sky with location,
  sunrise, sunset, day length, weather, clock offset, updated time) is a
  section inside the Settings sheet below the three entries, inside a
  scrolling themed column (`.settings-scroll`). Opening Settings polls aux at
  once. Settings stays long-press Back only and is not swipeable.
- Harness: status rows/state checks run inside `#settings-overlay`; Settings
  column scrolls; alternate branch states after close/reopen; Settings is not
  a card; no direct buttons.

### 6. Heart (Liked Songs) fix

What was wrong / found:

- **Hit target**: the mascot svg is 360x300 with `overflow: visible`; its hill
  ellipse spills over the home now-playing strip and, once the card is
  settled, was the element hit at the centre of `#home-heart` (harness
  `elementFromPoint` showed `ellipse < svg#bunny-svg`). A tap meant for the
  home heart could land on the mascot. Fix: `.bunny-stage { pointer-events:
  none }`; harness asserts the heart is the hit target at its centre.
- **Timeout / read-back race**: the POST used the 3 s fetch timeout while the
  daemon runs a Spotify pathfinder mutation over the tether, and the page
  re-read once immediately. Now the POST timeout is 8 s, the read-back is
  retried up to 4 times 450 ms apart while it still shows the old value, and a
  failed/timed-out POST still triggers one truth read. The daemon's read stays
  the truth (its POST reply is an echo of the requested value).
- **Live daemon evidence** (read-only over the USB tether, 172.16.42.2:3678,
  portrait.18 device): `GET /player/saved?uri=` returned `{"saved":true}` for
  three real tracks from the Liked Songs collection and `{"saved":false}` for
  an unsaved/pending URI (plus `{"saved":false}` after the saved:false probe).
  `POST /player/saved` with the page's exact body `{"uri","saved"}` is
  accepted (200) and the daemon log shows `liked songs: added/removed <uri>`,
  but it returned 200 `{"saved":true}` and logged "added" for a nonexistent
  `spotify:track:0000000000000000000000` while GET right after returned
  `{"saved":false}`. So the POST response cannot be trusted as proof; a real
  Like round-trip against Spotify was not performed (it would modify the
  library). Daemon binary (AArch64 Go 1.27.5) read: `handleApiRequest` handles
  `get_saved` (`checkTrackSaved` -> `areEntitiesInLibrary`) and `set_saved`
  (`setTrackSaved` -> CURATE/UNCURATE), request struct
  `{Uri string "uri"; Saved bool "saved"}`, returns `{"saved":<bool>}`.
- Harness: `heart: a slow write with lagging read-backs ...` (1.2 s POST,
  two stale read-backs, heart stays optimistic then ends filled, read retried
  >= 4 times) plus the original heart test.

### Verification

- Two consecutive builds identical: zip SHA `aa76d110...89a49c3b`, rootfs
  `5550b683...3dfb298a9`; `verify_image.py` 38/38 PASS, e2fsck clean.
- Page harness (Chromium 69 headless 480x800): **58/58 PASS**.
- Chrome 69 compat scan PASS; voice helper 56/56; splash 19/19.
- Screenshots (headless): `playing_page_dots.png` (vertical dots on the
  playing card), `settings_status.png` (status section in Settings),
  `settings_status_offline.png`, `settings.png`, `playing_lyrics.png`,
  `playing_playlists.png`, `playing.png`.
- Not verified on hardware: flashing .19; the dial paging, touch scroll /
  lyrics hold, new page-dot column, Settings status on the real panel; a real
  Spotify Like write from the device (no real like/unlike was performed).

## 1.3.0-portrait.20 - rabbit-tech mascot redraw + accessory states; 12-hour AM/PM baseline; OS3 card text +25%

Image: `OS3Thing-1.3.0-portrait.20.zip` (507,202,831 bytes), SHA-256
`a0701e62eee3c0252b348317a2f1384b2429bc78239d1c9ceed15b3945518fd0`.
Rootfs (both slots) `e1587c0016e27dc1d8fa5aca542b319277b0b66345ccea5d50af4bc7e2372118`; 466.75 MiB of 516.
UI-only pass (`ui/`); version strings (`meta.json`, `/etc/mira/version.txt`).
Two consecutive builds identical. Not flashed.

### Home mascot redrawn (rabbit-tech sticker style)

Reference: `OS3\reference\rabbit-tech-mascot\STYLE-GUIDE.md` + the four GIFs.
The rabbit mascot is rabbit inc.'s character (unofficial reference use, not
ours). The home-card rabbit is now a head-only die-cut sticker: cream fill
`#EBE8E2`, black line, thick white outer keyline `#FEFEFE`, two blade ears
(left leaning, right near upright), rounded wedge head, slash at the left edge
+ X eye + heavier arc eye, no mouth/nose, flat fills only. Authored in a
240x320 quad (0.75 w:h, ears top ~40%, head lower ~58%) and placed
`translate(75.6 6) scale(0.87)` in the 360x300 stage SVG; inline SVG only, no
external asset. The page accent `#ffcf8a` (from `style.css`) is used on the
accessories only, never on the rabbit; the sleeping zzz is now the accent too
(was brand orange). The existing idle float (`mascotHop` 2.5 s, 13 px hop, +/-2
deg sway, ears 2.9/3.4 s) is kept as the default float animation.

White keyline = a twin of every silhouette path (`.mk`, stroke 29 = 9 black +
2x10 white) painted first in `.key-layer`; the ear-flick key twins reuse the
exact ear path so they share its fill-box pivot and turn with the ear.

### Accessory states (one at a time) and priority

`#bunny[data-mascot]` = `default | sunny | rainy | cold | snowy | windy |
music | music-paused | query`, resolved by `mascotState()` (app-render.js) and
applied by `renderMascot()`. CSS shows only the matching `.acc.a-<state>` set
(7 sets: 5 weather + music + query). Priority, highest first:

| Priority | State | Trigger | Accessory | Animation |
| --- | --- | --- | --- | --- |
| 1 | `query` | OS3 chat.message sent -> final agent reply (or error/close/expire/60 s) | AR eye display over ONE eye (right/arc eye): accent prism frame, dark lens, accent HUD bar/ticks, temple arm + accent module; X eye stays clear | default float (listening speed if listening) |
| 2 | `music` | track loaded and `is_playing` | over-ear headphones (accent cups, black band over the crest behind the ears) | dance `mascotDance` 0.92 s (ears 1.3/1.5 s), `is-dancing` |
| 2 | `music-paused` | track loaded, not playing | same headphones | default float (`mascotHop` 2.5 s) |
| 3 | `sunny` / `rainy` / `cold` / `snowy` / `windy` | weather mapping below | sunglasses / rain hat / knit beanie / ski goggles / scarf | default float |
| 4 | `default` | nothing matches | none | default float |

- **Weather mapping** (`mascotWeather(w)`, app-data.js) from the current_weather
  the page already fetches (`weathercode`, temperature C, `is_day`; `wind` is
  now stored from `windspeed` km/h). Order: snow 71-77, 85, 86 -> `snowy`;
  rain 51-67, 80-82, 95+ -> `rainy`; temperature < 5 C -> `cold`; wind >= 25 km/h
  -> `windy`; clear/mainly clear (0 or 1) in daylight -> `sunny`; else
  `default`. Clear at night is default. No reading, or a failed fetch with no
  cache -> `default`; a failed refresh keeps the last reading (no flicker); one
  transition per weather change.
- **Music**: headphones + dance only while `is_playing`; loaded-but-paused keeps
  the headphones on the default float; nothing loaded/stopped drops them.
- **OS3 query**: `state.os3.queryPending` is set in `os3Send()` after the frame
  is written and cleared on the final agent `chat.message`, an `error` /
  `closing` / `admission.refused` frame, socket close, `os3CloseSocket()`,
  `os3Expire()`, and a 60 s safety timer `OS3_QUERY_TIMEOUT_MS`. Drafts keep it
  set.
- **Listening pulses** still paint behind the rabbit in every accessory state;
  `is-listening` speeds the hop to 1.15 s (0.62 s while dancing).
- The sleeping `zzz` is hidden for `music` and `query`.

### 12-hour clock: AM/PM on the numerals' baseline

Dolac's photo of portrait.19 (12-hour mode) showed AM/PM sitting below the
bottom of the digits, pinned to the clock box bottom. `.clock-ampm` now uses
`bottom: 12px` (home: 152 px / line-height 0.96; Power Grotesk numerals
baseline is 12 px above the box bottom) and `line-height: 0.82` so the suffix's
box bottom is its own baseline; `#screensaver-time .clock-ampm { bottom: 13px }`
(132 px / line-height 1). AM/PM sits flush with the bottom of the digits.
Still out of flow (`left: 100%`): no width/height change, the within-1 px
24-hour layout comparison still passes.

### OS3 card text +25%

The OS3 card's own text is 1.25x larger (other cards unchanged): log bubbles
`.os3-msg` 16.9 px (13.5), `.os3-msg.sys` 15 px (12), `.os3-note` 15.6 px (12.5)
with mono `code` 14.4 px (11.5), `.os3-chip` 15 px (12, 38 px tall), `#os3-mic`
16.25 px (13, 44 px tall), `.os3-voice-hint` 14.4 px (11.5), `#os3-status`
15 px (12), `.card-os3 .eyebrow` 14.4 px (11.5). Line-heights stay proportional;
long unbroken words wrap (`overflow-wrap/word-break: break-word`); the log
remains the only scroller with the same dial/touch scroll and themed 6 px
scrollbar; bubbles stay inside the card and the 480 px panel.

### Verification

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.75 MiB used.
- Two consecutive builds identical: zip
  `a0701e62eee3c0252b348317a2f1384b2429bc78239d1c9ceed15b3945518fd0`, rootfs
  `e1587c0016e27dc1d8fa5aca542b319277b0b66345ccea5d50af4bc7e2372118`.
- Page harness 61/61 (new: mascot artwork/doctype, weather mapping + states +
  no flicker + failure default, music playing/paused/stopped, OS3 query window
  + priority, listening alongside headphones, AM/PM baseline on home +
  screensaver, OS3 card font sizes + no horizontal overflow incl. a 190-char
  word), Chrome 69 compat scan PASS, voice helper 56/56, splash 19/19.
- Screenshots (headless Chromium 69, 480x800, `tests/screenshots/`):
  `mascot_default.png`, `mascot_sunny.png`, `mascot_rainy.png`,
  `mascot_cold.png`, `mascot_snowy.png`, `mascot_windy.png`,
  `mascot_music_playing.png`, `mascot_music_paused.png`, `mascot_os3_query.png`,
  `mascot_priority_music_over_weather.png`, `home_mascot.png`,
  `home_clock_12h.png`, `screensaver_12h.png`, `os3_chat.png`, plus the
  re-rendered `home_idle.png`, `home_listening.png`, `os3_session.png`,
  `os3_voice.png`, `os3_scrollbar.png`.

No change to: daemon, rootfs base, helper, wake models, splash, boot, socket
protocol, heart behaviour, page dots, dial paging.

### Unverified on hardware

Not flashed. The mascot states, the AM/PM alignment and the larger OS3 text are
verified off-device in headless Chromium 69 at 480x800 only; their look on the
real 480x800 panel (and the real weather/playing/query transitions over the
tether) is unverified until flashed. The 60 s query-window safety timer was not
waited out in a test (code path only; the reply/error/close clears were tested).

## 1.3.0-portrait.21 - mascot redrawn from the reference GIF frame; OS3 card corner mascot; headband layering

Image: `OS3Thing-1.3.0-portrait.21.zip` (507,199,985 bytes), SHA-256
`c31ad31b85547a6ec9f7b8ad63cb346c0692f3162a0ffb6bd1e47e6c701baa98`.
Rootfs (both slots) `e7e68355d5df5067abba4a380ef841f1125f862af36447324148cd2ba435c082`;
466.76 MiB of 516. UI-only pass (`ui/`); version strings (`meta.json`,
`/etc/mira/version.txt`). Two consecutive builds identical. Not flashed.

### Mascot redrawn by tracing the reference GIF frame 0

Dolac rejected the portrait.20 art (blunt wedge head, two fat slab ears, face
stuck on). The new rabbit is traced from frame 0 of
`rabbit_r1_playful_animated.gif` (middle sticker), isolated as the rabbit body
(cream fill + black line, keyline excluded), cropped to its bounding box and
normalised to a 103x135 body space (matches the canonical favicon mark,
aspect 0.763):

- head: vertical sides at x 4.5 / 102.7, peaked ridge between the ears at
  y ~41 (crotch at 30.7% height), top-left shoulder sloping down to the left
  side, 45-degree slot line under the right ear out to the right side,
  chamfered bottom corners with a flat bottom at y 135;
- ears: tapered blades - left leans 25 deg from vertical with a rounded base
  sitting on the head's shoulder; right has a vertical inner edge and an outer
  edge flaring from x 68 at the top to 99.6, with a 45-degree cut base;
- face: slash at the left edge (curved tick), X eye, heavier arc eye; no
  mouth/nose; face sits on the left half of the head (3/4 view);
- line 4 units (of 103 body width), face 3 / 3.5, white die-cut keyline 4
  outside; flat fills only, accent `#ffcf8a` on accessories only.

Path coordinates are the traced line-centre outline (trace inset by half the
4-unit line: `x' = x * 0.9626 + 1.93`); the body group is placed
`translate(75.59 8.19) scale(2.0272)` in the 360x300 stage (same on-screen
footprint as before, ~201x264 px). Overlaying the drawn outline on the traced
frame gives **silhouette IoU 0.961** (bbox-normalised, 103x135); the
portrait.20 wedge scores 0.874 on the same measure and the new harness test
requires `>= 0.93`.

The state machine is unchanged: query > music (playing / paused) > weather
(sunny / rainy / cold / snowy / windy) > default, the weather mapping, the
query window, the 60 s cap, listening pulses behind the rabbit, the idle
float and dance all keep working. Accessories were redrawn for the new head:
sunglasses, rain hat (crown + accent band behind the ears, brim in front),
knit beanie (accent crown + cream ribbed cuff), ski goggles, scarf (wrap +
knot + tail), over-ear headphones, AR one-eye display over the arc eye with
temple arm + accent module.

### Headphone layering (Dolac's feedback)

The headband crosses the ears in FRONT of them but goes BEHIND the head: a
copy is painted before the head (the opaque cream head, its ink line and the
face strokes cover it, so the band never crosses the face or eye), and a
second copy clipped to the two ear silhouettes is painted after the ears. The
left cup now sits behind the head's left edge (only its outer crescent shows,
as in the reference headset sticker); the right cup stays in front. A harness
assertion checks the layer order (band before head; ear-clipped band after
the ears; left cup before head; right cup after face).

### OS3 card corner mascot (second instance of the same drawing)

One drawing, two instances: the rabbit artwork now lives once in
`#mascot-tpl` (a 0x0 inline svg in `index.html`) and `buildMascot()`
(app-render.js, called once from init) clones it into the home stage
(`#bunny-svg`) and into a new corner box on the OS3 card (`#os3-mascot`),
then drops the template from the DOM. Both instances carry identical path
data (asserted by the harness).

The corner box sits at `right: 26px; bottom: 74px`, sized by the CSS variable
`--os3-mascot-w` (104 px, svg viewBox 56 -6 252 298 -> 104x123 px; the drawn
rabbit is ~84 px wide inside it). It is right of the chip rows and the Talk
row, below the log (and its themed scrollbar) and above the nav dots; the
chips and voice row reserve the same width (`margin-right: calc(var(
--os3-mascot-w) + 14px)`, so the default chip layout is unchanged) and long
chip labels wrap/ellipsize instead of running into it.

States are OS3-only: the same AR one-eye display while `state.os3.queryPending`
is set (`os3MascotState()`), listening pulses behind the rabbit while the
voice helper listens (`is-listening` mirrored by `renderVoice()`), otherwise
the plain rabbit (no weather/music accessory on this instance). The pulses
use the same 2.1 s ring but scaled to the corner box (`pulseRingCorner`) so
they stay inside the clipped svg. Animations run only while the OS3 card is
the visible card (`body[data-card="os3"]`; the rule pauses them otherwise and
the hidden card already stops them).

### Checks

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.76 MiB used.
- Two consecutive builds identical (zip + rootfs hashes above).
- Page harness (Chromium 69 headless 480x800) **63/63** - 2 new tests:
  - mascot silhouette vs the traced reference rows (IoU 0.959 measured, gate
    >= 0.93; notch open at 22% height; body aspect 0.76);
  - OS3 card corner mascot: corner box clear of chips / Talk / hint / nav /
    log at the default chip text and with an over-long chip label, drawn
    rabbit inside its box, plain while home shows music, query visor on
    `queryPending`, listening pulses visible + behind the rabbit + hidden
    again when idle, long scrolled log clear, animations paused off-card,
    identical path data to the home instance; plus the headphone layer-order
    assertions in the music test.
- Chrome 69 compat scan PASS; voice helper 56/56; splash 19/19.

### Screenshots (`tests/screenshots/`, 480x800)

`mascot_default.png`, `mascot_sunny.png`, `mascot_rainy.png`,
`mascot_cold.png`, `mascot_snowy.png`, `mascot_windy.png`,
`mascot_music_playing.png`, `mascot_music_paused.png`, `mascot_os3_query.png`,
`mascot_priority_music_over_weather.png`, `home_mascot.png`,
`mascot_vs_reference.png` (side-by-side sheet: reference GIF frame 0, new
default, all accessory states and the OS3 corner states), `os3_mascot.png`,
`os3_mascot_query.png`, `os3_mascot_listening.png`, `os3_mascot_long_log.png`.

### Unverified on hardware

Not flashed. The new drawing, its accessory states, the headphone layering and
the OS3 corner mascot are verified in headless Chromium 69 at 480x800 only,
not on the real panel; real weather / playing / query transitions and the
animation cost on the 512 MB device are untested.

## 1.3.0-portrait.22 - mascot design pass (rim-less, measured face, hats over ears); splash re-render; 4th chip; corner fit

Image: `OS3Thing-1.3.0-portrait.22.zip` (507,204,063 bytes), SHA-256
`5fc5fb040aa0f22eac7e1a4c29beaeb3c3e55926b32b5ba3c6f228a3210a4d63`.
Rootfs (both slots) `7d231f7e2f0644ac2d454e0b98f30cff3538e9eff9a1bec7c4ef1cb276bb36cd`;
466.77 MiB of 516. UI + splash pass (`ui/`, `splash/`, `overlay/etc/weston/`),
version strings (`meta.json`, `/etc/mira/version.txt`). Two consecutive builds
identical. Not flashed.

### What was goofy in portrait.21, and what changed

portrait.21 got the silhouette right (IoU 0.961) but the face and accessories
were guessed, not measured:

| Portrait.21 problem | Portrait.22 fix |
| --- | --- |
| Arc eye huge: 0.24 of head width, low, thick semicircle | Arc eye 0.150 of head width (reference 0.150), x 0.333..0.487, y 0.661..0.780, stroke 4.2; asymmetric - right end sweeps lower like the sticker |
| X eye a stubby rotated cross (11 units wide x 14 tall, arms at ~25/30 deg) | Clean 45-degree X, ink 0.146..0.256 x 0.651..0.782, stroke 3.8 |
| Slash a long diagonal running along the left outline (y 84.5..97.4) | Short reference hook at the left edge: ink x 0.045..0.134, y 0.526..0.607, stroke 3.8 |
| White die-cut keyline / sticker rim - loud, cut-out look (Dolac: rim-less everywhere) | No keyline: flat cream #EBE8E2 fill + black ink line only, page and splash |
| Hats sat behind the ears (beanie crown/pom tucked behind, ears through the dome) | Rain hat, beanie, goggles, sunglasses painted AFTER the ears; ear tips poke out above the hat |
| Accessories oversized/awkward (wide floppy brim, bullseye headphone cups, visor off-centre) | Round sunglasses on the eye band; bucket rain hat (dome + accent band + brim); ribbed knit beanie with pom; ski goggles; scarf; headphones with a cup highlight; AR visor centred on the arc eye |
| OS3 corner box clipped the ear tips at the top of the hop | Padded viewBox `44 -28 268 322` (104x125 px box): whole silhouette incl. ears stays inside through the float |
| Only 3 suggestion chips | 4th chip: "What's next?" -> sends "What should I do next?" as a chat.message (same handler/voice as the other three) |

### Face: measured from the reference sticker

Frame 0, middle sticker of `rabbit_r1_playful_animated.gif`; head box
x 10.6..110.7 px, y 48..143.5 px (100.1 x 95.5 px). Ink box (stroke included)
as a fraction of the head box:

| Mark | Reference | Drawn (harness measurement) | Stroke / head width |
| --- | --- | --- | --- |
| slash/hook | x 0.044..0.134, y 0.524..0.607 | x 0.045..0.134, y 0.526..0.607 | 0.040 (ref 0.040) |
| X eye | x 0.154..0.254, y 0.649..0.785 | x 0.146..0.256, y 0.651..0.782 | 0.040 (ref 0.040) |
| arc eye | x 0.334..0.484, y 0.660..0.764 | x 0.333..0.487, y 0.661..0.780 | 0.044 (ref 0.044, heavier) |

Tolerance 0.02 of the head box on every edge; the harness also gates the arc
as the heavier stroke, the X aspect (1.0-1.45) and the arc width (~1.2-1.7x
the X). Body-space paths: slash `M 12.4 93.6 ...` sw 3.8; X
`M 22.0 102.2 L 28.6 110.2` / `M 28.6 102.2 L 22.0 110.2` sw 3.8; arc
`M 39.8 106.2 ... 50.2 109.8` sw 4.2. Silhouette (head + ears) unchanged:
**IoU 0.959** vs the traced frame (gate >= 0.93).

### Rim-less (house style, all projects)

No key layer, no `.mk` twins, no white stroke/fill in `.bunny-body`; harness
asserts `keyParts === 0` and `whiteParts === 0` on both instances. The shared
reference `OS3/reference/rabbit-tech-mascot/STYLE-GUIDE.md` (plus its
README/REPORT) now states the rim-less rule for every current and future
project, noting the GIFs still show rabbit inc.'s white rim (shapes, faces,
accessory placement and animation are still cribbed from them).
CategoryHopper 2.3.x still carries the rim - its own follow-up, not this lane.

### Splash

`splash/make_splash.py` draws the rim-less traced mascot (cream fill + black
ink, face strokes 3.8/3.8/3.8/4.2, 226 px wide). Wordmark colours swapped:
**"OS3" white `#FFFFFF`**, **"Thing" rabbit.tech orange `#FF4D06`**; the
wordmark ink box is centred on x=240. `splash/splash-480x800.png`,
`bootup_spotify.bmp` and `logo.dump` regenerated; overlay
`etc/weston/background.png` updated. `check_splash.py` 19/19.

### OS3 card corner + 4th chip

- `#os3-mascot-svg` viewBox `44 -28 268 322` (was `56 -6 252 298`): the drawn
  rabbit sits inside the 104x125 px box with slack above for the hop; harness
  measures the artwork at `translateY(-13px) rotate(2.2deg)` in plain, query
  and listening states and asserts it stays inside `#os3-mascot` and the
  480x800 viewport.
- 4th chip "What's next?" (`data-prompt` "What should I do next?") - a plain
  `chat.message` send, same `.os3-prompts` handler, same voice as the plan /
  updates / tasks chips. Harness asserts 4 chips, the labels/prompts and that
  tapping the 4th sends its prompt, shows it in the log and turns the corner
  mascot to query until the reply lands.

### Checks

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.77 MiB used.
- Two consecutive builds identical (hashes above).
- Page harness (Chromium 69 headless 480x800) **65/65** - new: face
  proportions vs measured reference, hat layering (paint order + raster
  no-ear-over-hat); plus rim-less, corner-fit, 4-chip and corner-visitor
  assertions.
- Voice helper 56/56; splash 19/19; Chrome 69 compat scan PASS; no leftover
  processes or ports.

### Screenshots (`tests/screenshots/`, 480x800)

`mascot_default.png`, `mascot_sunny.png`, `mascot_rainy.png`,
`mascot_cold.png`, `mascot_snowy.png`, `mascot_windy.png`,
`mascot_music_playing.png`, `mascot_music_paused.png`, `mascot_os3_query.png`,
`mascot_priority_music_over_weather.png`, `home_mascot.png`,
`mascot_vs_reference.png` (reference frame 0 beside the default and all nine
states + OS3 corner states), `mascot_face_closeup.png` (reference face beside
the drawn face, head box matched at 430 px), `os3_mascot.png`,
`os3_mascot_query.png`, `os3_mascot_listening.png`, `os3_mascot_long_log.png`,
`boot_splash.png`.

### Unverified on hardware

Not flashed. Everything is verified in headless Chromium 69 at 480x800 (and
the splash in `check_splash.py` / the Chromium render of its fixture), not on
the real panel: real weather / playing / query transitions, the new hat
layering on hardware, and animation cost on the 512 MB device are untested.
CategoryHopper's rim removal is not done here.

## 1.3.0-portrait.23 - hat ear clip (ear bases hidden under the beanie and rain hat)

Image: `OS3Thing-1.3.0-portrait.23.zip` (507,189,659 bytes), SHA-256
`2d6ab5d3f3a13757fba11fad65bdc0687b18d535e2bea2c4860b3de105c53037`.
Rootfs (both slots) `1752b6435f1015e440c0013432607f22f4a65e1359e23683faadfd422a8e0f92`;
466.77 MiB of 516. UI-only pass (`ui/index.html`, `ui/style.css`), tests,
version strings (`meta.json`, `/etc/mira/version.txt`). Two consecutive builds
identical. Not flashed.

### What was off in portrait.22

Dolac, after seeing portrait.22 on the device: "The fixed accessory work is
better, but its still a bit off, you shouldnt be able to see the base of the
ears for accessories like hats."

Portrait.22 painted the hats after the ears, but the full ears were still drawn
underneath: the ear outline and base showed beside and below the beanie crown
and cuff and the rain-hat crown, so the ear read as passing through the hat.

In the reference stickers (beanie, bucket hat, cap, top hat) only the ear tip
pokes out above the hat; the ear below the hat line is not drawn and the hat's
own outline is the silhouette there.

### What changed

| State | Change |
| --- | --- |
| cold - knit beanie | Crown widened to body x 4.6..99.4 (apex y 18.6), cuff x 2.8..101.2 (y 53.6..67.2), pom at (52, 10.2) r 8.2, 6 knit ribs + 7 cuff ribs re-spaced. Ears clipped to the region above the crown curve (#mascot-hat-clip-cold) |
| rainy - bucket hat | Crown widened to x 6..98 (apex y 20.5), accent band x 6..98 (y 52..60), brim unchanged (x 3..101). Ears clipped above the crown curve (#mascot-hat-clip-rainy) |
| snowy - ski goggles | Unchanged: sits on the eye band, clear of the ear bases - ears not clipped |
| sunny - sunglasses | Unchanged: eye band, clear of the ear bases - ears not clipped |
| windy - scarf | Unchanged: neck wrap, clear of the ears - ears not clipped |
| music / music-paused | Unchanged: band in front of ears / behind head, left cup behind, right cup front |
| query | Unchanged: AR visor over one eye |
| default | Unchanged: no accessory, silhouette IoU 0.959 |

How the ear clip works:

- Each ear is wrapped in a non-animated `<g class="ear-slot">` around the
  animated `.ear.ear-l` / `.ear.ear-r` group. The flick animation still runs on
  the inner group, so the cut stays locked to the hat.
- Two clipPaths in `#bunny-svg` defs are the region ABOVE each hat's crown
  curve (the crown path continued horizontally at its base):
  `#mascot-hat-clip-cold` (beanie crown `M 4.6 62 C 4.6 37 22 20 52 18.6
  C 82 20 99.4 37 99.4 62`, base y 62) and `#mascot-hat-clip-rainy`
  (rain-hat crown `M 6 60 C 6 35 22 21.5 52 20.5 C 82 21.5 98 35 98 60`,
  base y 60).
- CSS clips the wrapper only in those states:
  `.mascot-root[data-mascot="cold"] .ear-slot { clip-path: url(#mascot-hat-clip-cold); }`
  and `rainy` / `#mascot-hat-clip-rainy`. The crown is painted after the ears
  and covers the cut, so the crown outline is the silhouette and only the ear
  tip pokes out above it.
- Rim-less is untouched (no white keyline). Splash unchanged (default mascot,
  no hat) and still renders (19/19).

### Tests

- `tests/run_page_tests.mjs` `mascot hats` extended (page harness 65/65):
  for cold and rainy it reads the `.ear-slot` computed clip (expects
  `mascot-hat-clip-<state>`), rasterises the clipped ears and hat fills at 4x
  and asserts:
  - `belowHatLine = 0`: no visible ear fill or ink pixel below the crown's top
    curve outside the hat;
  - the ear tip above the crown is still drawn (`visEar > 800` px, both sides
    `> 200` px);
  - non-vacuous: the unclipped ear would leave `rawBelow > 500` px below the
    crown line (cold 3591, rainy 1580).
  snowy / sunny assert no clip. Paint order (`hat group > .ear-slot[1]`) and
  `earOverHat = 0` are kept.
- `mascot music`: headphone paint order now measured through the `.ear-slot`
  wrappers; all other assertions unchanged.
- `tests/make_mascot_sheet.py` adds `mascot_hats_closeup.png`: cold, rainy,
  snowy, sunny and windy rendered from `#mascot-tpl` at 600x720 (own CSS +
  defs) beside the matching reference sticker cell; the existing
  `mascot_vs_reference.png` and `mascot_face_closeup.png` are re-rendered.

### Checks

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.77 MiB used.
- Two consecutive builds identical (hashes above).
- Page harness (Chromium 69 headless 480x800) **65/65**; `MASCOT_IOU 0.9591`.
- Voice helper 56/56; splash 19/19; Chrome 69 compat PASS; no leftover
  processes or ports.
- Mirror synced to `C:\Users\nonmi\OS3\carthing-mira-os3\`.

### Screenshots (`tests/screenshots/`, 480x800)

`mascot_default.png`, `mascot_sunny.png`, `mascot_rainy.png`,
`mascot_cold.png`, `mascot_snowy.png`, `mascot_windy.png`,
`mascot_music_playing.png`, `mascot_music_paused.png`, `mascot_os3_query.png`,
`mascot_priority_music_over_weather.png`, `home_mascot.png`,
`os3_mascot.png`, `os3_mascot_query.png`, `os3_mascot_listening.png`,
`os3_mascot_long_log.png`, `boot_splash.png`, and the sheets
`mascot_vs_reference.png`, `mascot_face_closeup.png`, and the new
`mascot_hats_closeup.png` (each hat/head-wear state beside its reference).

### Unverified on hardware

Not flashed. Everything is verified in headless Chromium 69 at 480x800 (and the
splash in `check_splash.py`), not on the real panel: the ear clip in the
device's Chromium, the hat alignments on the panel, and animation cost on the
512 MB device are untested.

## 1.3.0-portrait.24 - playlists auto-refresh when the page gains focus

UI-only pass (`ui/app-data.js`, `ui/app-input.js`, `ui/app-render.js`,
`ui/app-main.js`). Output zip `OS3Thing-1.3.0-portrait.24.zip` (507,190,431
bytes), SHA-256 `5e74292d4280a370bc58ba10261d1a4da087200cab244f1112b67c5cbe329827`;
rootfs (both slots) `502e1833a357eeda4f40493df4b8b4d82dd2b3363262002dbf7b7ad658f6d903`.

- `notePlaylistsFocus()` (`ui/app-data.js`) refreshes the playlist list once
  when the playing card's page 2 (playlists) first gains focus/visibility:
  playing card active + `npPage === 2` + document visible. Staying focused
  never re-fetches; focus toggles within 250 ms coalesce into one fetch.
- Hooks in `setCard()` (`ui/app-input.js`), `setNpPage()` (`ui/app-render.js`)
  and the `visibilitychange` listener (`ui/app-main.js`).
- Unchanged: startup fetch, Refresh button, loading/empty/unavailable states,
  tap-to-play; page harness 66/66 (new `playlists auto-refresh` test, 23
  checks); `verify_image.py` 38/38; Chrome 69 compat PASS; two builds
  identical. Not flashed.

## 1.3.0-portrait.25 - animated boot splash

UI pass + splash source (`ui/index.html`, `ui/style.css`, `ui/app-main.js`,
`ui/splash-bg.png`, `splash/make_splash.py`, `splash/check_splash.py`). Output
zip `OS3Thing-1.3.0-portrait.25.zip` (507,176,427 bytes), SHA-256
`e71dcef214bdd42f659cd9e6606b0df1af344e6d202a511ff568d90e6a93f3da`; rootfs
(both slots) `13960ff97b2ff59dcd292cd584d9ac9924a7730ce1405072eb0ecfd00a530fe5`.

- **Where the animation can live.** The boot splash before Chromium is the
  still `logo.dump` `bootup_spotify` BMP (U-Boot) and the still
  `/etc/weston/background.png` (weston) - neither is HTML, and no script runs
  before Chromium. The animation is therefore the Chromium page's
  `#boot-splash` overlay: the instant the page paints it shows the same
  picture and animates the rabbit for one 1.4 s loop, then fades to the
  dashboard.
- **Same picture.** `splash/make_splash.py` now also writes
  `splash-wordmark-480x800.png` (background + wordmark, no rabbit), copied to
  `ui/splash-bg.png`. The overlay draws the rabbit as SVG with the same path
  data as `#mascot-tpl` and the same placement as the bitmap (translate
  125.963 178.254, scale 2.20874 = 226 px wide, top y=180, centred x=240).
- **Animation.** CSS keyframes: bop 11 px, ears flop, 1.4 deg sway, arc eye
  blink once per 1.4 s loop. Rim-less cream `#EBE8E2` + black ink; no hats in
  the splash art. Overlay `z-index: 4096` over `#121212`.
- **Dismissal.** 1250 ms after init, or on the first key / wheel / tap; 300 ms
  fade then the node is removed. `window.__dash.bootSplash()` seam.
- Tests: page harness 67/67 (new `boot splash` test, 26 checks);
  `check_splash.py` 22/22 (3 new); `verify_image.py` 38/38; compat PASS; two
  builds identical. Headless preview: `tests/run_boot_splash_preview.mjs` and
  `tests/make_boot_splash_gif.py` -> `tests/screenshots/boot_splash_anim/`
  (8 PNG frames at 480x800) and `tests/screenshots/boot_splash_anim.gif`.
- Not flashed; not verified on the real panel.

## 1.3.0-portrait.26 - wordmark outline fills during the boot splash

UI pass + splash source (`ui/index.html`, `ui/style.css`, `ui/app-main.js`,
`ui/splash-outline.png`, `splash/make_splash.py`, `splash/check_splash.py`,
`splash/splash-outline-480x800.png`). Output zip
`OS3Thing-1.3.0-portrait.26.zip` (507,153,489 bytes), SHA-256
`ffd785b4f0f0cdda0566b4f4afa6d0ba1e40e312d719ff908087ffba3e79fa8c`; rootfs
(both slots) `a0501b208fff2e3a103f9af7c2825bcd9b1030dc47c15a3036a2a7ccda776a8e`.

- **Hollow wordmark asset.** `splash/make_splash.py` gained
  `render_outline()` + a shared `wordmark_layout()` (so outline and fill
  register pixel for pixel). `splash-outline-480x800.png` is the same #121212
  splash with the wordmark drawn as a contour band only (~3.3 px stroke, no
  fill; white "OS3", #FF4D06 "Thing"); copied to `ui/splash-outline.png`.
- **Fill layer.** `#boot-splash` now paints `splash-outline.png` as its base
  and a `.bs-fill` clip (overflow hidden, left 54 px = wordmark ink box) holding
  `splash-bg.png`. Its width animates 0 -> 372 px over 1.25 s (`bsWordFill`,
  linear, forwards) so the filled wordmark wipes left to right over the hollow
  letters; rabbit animations from portrait.25 unchanged.
- **Sync: timed, not a boot signal.** The page has no real boot-progress
  signal - it cannot see U-Boot/kernel/weston stages, and its own init is the
  dashboard already running underneath. So the fill is an honest timed wipe
  across the splash's own 1250 ms lifetime (`SPLASH_MIN_MS`), not a progress
  meter claiming to know boot state. Early key/wheel/tap still dismisses at
  whatever fill point it reached. `bootSplash()` now also returns `progress`
  (0..1, 1 once dismissed).
- **Dismissal timing unchanged**: 1250 ms after init or first input, 300 ms
  fade; boot never waits on the splash.
- Tests: page harness 67/67 (boot splash test now 37 checks: outline/fill
  assets, `bsWordFill` 1.25 s linear forwards, frozen clip widths 0 / ~186 /
  372 at 0 / 625 / 1250 ms, seam progress); `check_splash.py` 27/27 (+5:
  outline size/bg, byte-identical to `ui/splash-outline.png`, hollow glyph
  interiors, traces the fill contour, colours); `verify_image.py` 38/38 (13
  top-level UI files; version = 1.3.0-portrait.26); compat PASS; two builds
  identical. Headless preview: 8 frames 480x800 in
  `tests/screenshots/boot_splash_fill/` (frame 00 empty outline -> 07 full) and
  `tests/screenshots/boot_splash_fill.gif` (112,590 bytes).
- Not flashed; not verified on the real panel.

## 1.3.0-portrait.27 - rabbit stamps into the splash with a medium burst on the hit

UI pass (`ui/index.html`, `ui/style.css`, `ui/app-main.js`), tests, docs,
version strings (`meta.json`, `/etc/mira/version.txt`). Output zip
`OS3Thing-1.3.0-portrait.27.zip` (507,141,391 bytes), SHA-256
`07a875d0779fbcaa1ca460ec4a51ded7b53afda79018ee68eaac6ab6190a5849`; rootfs
(both slots) `e79aaedb9dcf0fe1f7d452b7b7b4936ef67e81fe6b279da73e3f55d8b26e0a68`.

- **Stamp.** `ui/index.html`: the splash rabbit is wrapped in `.bs-stamp`
  (pivot 240, 470 = its ground line, view-box units). `ui/style.css`: one
  1.70 s timeline (`bsStamp`): at rest/bop until 1.19 s, oversized above the
  ground line at the 1.25 s hit (`translateY(-46px) scale(1.17)`), slammed
  squashed flat at 1.35 s (`scale(1.20, 0.66)`), tiny rebound at 1.50 s,
  settled at 1.70 s. Rim-less cream `#EBE8E2` + black ink unchanged.
- **Impact.** New `.bs-fx` SVG behind the rabbit: black contact shadow
  ellipse at (240, 474) (opacity 0 -> 0.6 at impact), cream ripple ring that
  expands from the contact point with constant stroke width, and 12 medium
  cream burst lines (44 px long, 7 px round caps, inner/outer radius 148/192
  around the rabbit centre 240, 325). Lowest ray end y=517 stays above the
  wordmark ink box (top y~537): the burst never covers the wordmark. Rays are
  out at 1.35 s and fade by ~1.53 s, gone before the splash fade.
- **Timing.** `ui/app-main.js`: `SPLASH_HIT_MS` 1250 (fill full -> hit),
  `SPLASH_HOLD_MS` 1700 (auto-dismiss 450 ms past the hit so the stamp is
  seen; node removed ~2.0 s after init, was ~1.55 s), `SPLASH_FADE_MS` 300.
  Early key/wheel/tap dismissal unchanged (skips the stamp). `bootSplash()`
  seam now returns `{present, dismissed, progress, hit, stamping}`.
- **Tests.** Page harness 67/67 (boot splash test 79 checks: stamp/burst
  structure, ray length and placement above the wordmark, seam hit/stamping at
  1.25 s, hold + dismiss timing, frozen-timeline states at 1150/1250/1300/
  1370/1470/1580/1700 ms); `check_splash.py` 27/27; `verify_image.py` 38/38
  (version = 1.3.0-portrait.27); compat PASS; two builds identical.
  Headless preview updated: 14 frames in `tests/screenshots/boot_splash_fill/`
  (t=0..1700 ms, fill -> stamp -> burst) and `tests/screenshots/boot_splash_fill.gif`
  (real-time frame durations, 197,386 bytes).
- Not flashed; not verified on the real panel.

## 1.3.0-portrait.28 - WinThing (Winamp-classic) skin across all screens + theme switcher

UI pass (`ui/index.html`, `ui/style.css`, `ui/app-core.js`, `ui/app-sheets.js`,
`ui/app-render.js`, `ui/app-input.js`, `ui/app-main.js`), tests, docs, version
strings (`meta.json`, `/etc/mira/version.txt`). Output zip
`OS3Thing-1.3.0-portrait.28.zip` (507,078,433 bytes), SHA-256
`6a4756febba8cd8056d62af56bba6dd68e15be8848246f0a0db6abf3efd88195`; rootfs
(both slots) `94a985535847ffd2cae37969f59e5f47ae5a1efe9acbc12ea09865615c3dd09a`;
466.87 MiB used of 516.

- **WinThing skin (`ui/style.css`, `body.theme-winthing`).** Winamp-classic skin
  on all screens as the default theme: dark-grey bevel chrome (face `#2a2a2e`,
  highlight `#444`, shadow `#111`), navy interior `#14142a`, black LCD panels
  `#000`, green LCD accent `#3dff6e`, square bevel buttons.
  - Home: green LCD clock on black LCD, black LCD weather strip, black
    now-playing strip with a green ticker; mascot night-sky scene untouched.
  - Playing pages 0/1/2: bevel title bars, art bezel, black meta LCD,
    19-bar `#np-spectrum` strip (bounces while playing, flat when paused; an
    activity indicator, not an analyser), green seek bar, bevel transport,
    lyrics (green current-line bar), playlists (black LCD list, blue
    selection, green scrollbar).
  - OS3: status LCD header, black log with white agent rows (green left rule)
    and blue user rows, bevel chips + Talk; corner mascot untouched.
  - Settings + Bluetooth / wake-word picker / reboot prompt / Connect OS3
    sheets: navy winamp window frame + bevel title bar, black LCD panels.
  - Light pass: screensaver clock green, nav/page dots bevel LED squares.
  - Untouched: mascot artwork (cream `#EBE8E2` + black ink; `--accent` stays
    `#ffcf8a`), `#veil`, `#boot-splash`, wordmark; font sizes, 44 px touch
    targets and pinned geometry unchanged.
- **State-driven bits (`ui/index.html`, `ui/app-render.js`).** `#np-spectrum`
  19 bars (`is-playing` class set from track.isPlaying); `#home-nowplaying`
  wrapped in `.np-strip-tick` and gets a marquee (`.is-tick`, `waTicker`,
  `data-tick` + `::after` copy) only when the title/artist overflows; textContent
  stays the plain string. Mira keeps the ellipsis.
- **Theme switcher (`ui/app-core.js`, `app-sheets.js`, `app-input.js`,
  `app-main.js`, `index.html`).** Settings (long-press Back) first row
  `#settings-theme`: visible "Theme: WinThing" / "Tap to switch to Mira OS3"
  label; tap toggles `body.theme-winthing` <-> `body.theme-mira` live (no
  reload); persisted in `localStorage` `carthing.theme.v1` (survives reload /
  reboot); default WinThing when unset; works under either theme.
  `window.__dash.setTheme/toggleTheme/theme()` seam.
- **Tests.** Page harness **68/68**: new themes test (122 checks: WinThing
  default class + pinned colours; spectrum playing/paused; ticker long/short;
  Settings row + live switch; both themes on all 3 cards, 5 sheets, screensaver
  and nav dots; persistence across reload both ways; mascot accent untouched).
  Updates where the skin legitimately changed the pinned expectation: generic
  screenshot richness floor is theme-aware (60 unique colours WinThing, 80
  Mira) and the OS3 scrollbar thumb pixel check accepts green in WinThing.
  `verify_image.py` 38/38; `check_splash.py` 27/27; compat PASS; two builds
  byte-identical.
- **Headless previews** (Chromium 69, 480x800): `winthing-home.png`,
  `winthing-playing.png`, `winthing-playlist.png`, `winthing-os3.png`,
  `winthing-settings.png` in `C:\Users\nonmi\OS3\os3thing-winamp-skin\`; the
  design-pass mock CSS was darkened to the same palette.
- Not flashed; look, animation cost and contrast not verified on the real panel.

## 1.3.0-portrait.29 - motion + ambient effects (off / subtle / full) and canonical-proportion mascot art

UI pass (`ui/index.html`, `ui/style.css`, `ui/app-core.js`, `ui/app-sheets.js`,
`ui/app-render.js`, `ui/app-input.js`, `ui/app-main.js`), splash, tests, docs,
version strings (`meta.json`, `/etc/mira/version.txt`). Output zip
`OS3Thing-1.3.0-portrait.29.zip` (507,044,810 bytes), SHA-256
`7bbf720b3b2eabd39eaf525654d532b826a29f5256bd3245a56eeef0e87f04ba`; rootfs
(both slots) `0a8c2e246f376231986f9ed8f68b29cfafcf943efe6acd48330245cfc11f9e52`;
466.89 MiB used of 516.

- **Motion + ambient quality (`Settings` -> `Motion & ambient`).** Persisted
  `carthing.fx.v1`, default `subtle`, cycles `subtle -> full -> off -> subtle`;
  `body[data-fx]` drives CSS/JS. Seams `window.__dash.setFx / cycleFx / fx() /
  ambient()`. 220 ms card/page slide-in (existing, transform + opacity);
  outgoing playing page slides out 160 ms; lyrics/playlist lists settle with a
  ~300 ms spring; blurred copied-art glow breathing behind the art
  (`#np-art-glow`); pointer parallax on `.art-wrap` capped at 4 px (subtle) /
  6 px (full); one `#ambient` canvas behind the content with 14 (subtle) / 30
  (full) flat LCD dust sprites, paused under veil/screensaver, hidden page,
  off quality or `body.is-reduced-motion` (set from `window.matchMedia`; no
  `@media` block so Chromium 69 stays clean). No analyser/FFT added.
- **Mascot art** remapped to the canonical mark proportions: body 103x139,
  aspect 0.74, ears top 40% (ridge 0.40), head lower 58%; line 6.2
  (6.0% of mark width), face strokes 6.2 / 6.2 / 7.0 (6.6% / 7.4% of head
  width, arc heaviest), same slash + X + arc face; accessories rescaled with
  the head and matched line weight; hats over the ear bases with tips above
  and the beanie/rain-hat ear clips following the new crown; rim-less kept.
  Splash and `ui/splash-bg.png` / `ui/splash-outline.png` regenerated.
- **Tests.** Page harness 69/69 (new motion + ambient test, 58 checks);
  mascot gates updated to the style guide (IoU vs the canonical
  `rabbit-favicon` mark >= 0.82 measured 0.840, aspect 0.74, ridge 0.388,
  face strokes 6-8% of mark width); `check_splash.py` 27/27;
  `verify_image.py` 38/38; compat PASS; two builds byte-identical.
- Not flashed; not verified on the real panel.

## 1.3.0-portrait.30 - phone companion media source strip

Adds the phone media helper as a second source on the playing card. The Mira
daemon path is untouched; page change folded in from demo branch `142d815`
(flex-gap styles swapped for margins to keep Chrome 69 clean). Output zip
`OS3Thing-1.3.0-portrait.30.zip` (518,096,002 bytes), SHA-256
`0f8a10255c75f828a2b91eb591428da37c049a390627abd99b267ba5cc570675`; rootfs
(both slots) `585411a9669a6c4ca31825a0260dd490b3075af8d48b46515cff7e658c6f72d0`;
466.89 MiB used of 516.

- **Phone source strip (`#np-phone`).** On playing-card page 0, polled every
  1.5 s from `GET http://172.16.42.1:8477/session` over the Bluetooth tether
  (`?phone=<url>` override kept); shows app/source, state, art, title, artist
  and Prev / Play-Pause / Next / +15 s buttons that `POST /command` to the
  helper with the shown package. Hidden until a session answers; offline keeps
  the last known session marked "(offline)". Mira daemon playback unchanged.
- **Tests.** Page harness 69/69; compat PASS (no post-Chrome-69 features);
  `verify_image.py` 38/38; `check_splash.py` 27/27; helper stub render
  (`tests/phone_source_render_demo.mjs`) PASS (strip visible with art, buttons
  post `playpause` and `next`).
- Not flashed; not verified on the real panel or the real tether
  (`172.16.42.1:8477` from the Car Thing).

## 1.3.0-portrait.32 - phone source picker (playing card follows the phone)

The playing card now follows a playing session on the phone companion media
helper; the Mira daemon's Spotify state is the fallback when the phone is idle.
Built on portrait.30, this image carries portrait.31 and portrait.32:
portrait.31 moved the OS3 card onto the phone companion bridge, portrait.32
adds the source picker on top of portrait.30's phone media strip. Output zip
`OS3Thing-1.3.0-portrait.32.zip` (507,095,750 bytes), SHA-256
`c7611ca15257efd0bf53a3f856ff953ddc45fc5a665c046914b7f3a6bf90f773`; rootfs
(both slots) `82947c4af74df8fec426f462204a536c73ab5783d03c421514eb47417839e6ab`;
466.88 MiB used of 516.

- **Source picker (`ui/app-data.js`, `ui/app-render.js`).** `phonePick` now
  prefers the most recently updated playing session (`updated` timestamp)
  among the sessions the phone helper reports, rather than the first playing
  one; it still falls back to the first session when none is playing. The
  playing card, home now-playing strip, mascot music state, progress bar
  (`currentPosition`, extrapolated from `updated` while playing), device label
  (`Phone - Audible` / `Phone - Spotify` / `Phone`) and lyrics page follow the
  playing phone session while one exists. Phone audio has no synced lyrics:
  the lyrics page shows the phone track name and the honest "No lyrics for
  this track" state instead of the daemon's lyrics.
- **Card transport follows the source (`ui/app-input.js`).** The card's
  play/pause, prev and next buttons (and the Enter key on the playing card)
  post to the phone helper while its session is playing, and to the Mira
  daemon otherwise (`cardTransport`). The phone strip's own buttons still post
  to the helper.
- **Phone media strip (portrait.30, carried).** `#np-phone` on playing-card
  page 0, polled every 1.5 s from `GET http://172.16.42.1:8477/session` over
  the Bluetooth tether (`?phone=` override kept); shows app/source, state,
  art, title, artist and Prev / Play-Pause / Next / +15 s buttons that
  `POST /command` to the helper with the shown package. Hidden until a session
  answers; offline keeps the last known session marked "(offline)".
- **OS3 card on the phone companion bridge (portrait.31, carried).** The card
  polls `GET <phone>/os3/status`, sends with `POST <phone>/os3/send {"text":...}`
  and reads replies from `GET <phone>/os3/replies?since=<id>` on port 8477
  (`?phone=` override kept, default `http://172.16.42.1:8477`). The retired
  PowerShell hop (`irm http://172.16.42.2:8980/os3.ps1|iex`) and the page's
  own OS3 WebSocket are gone; the Connect OS3 sheet points at the OS3Thing
  Media Helper on the phone. Voice and card behaviour kept; no text input box.
- **Tests.** Page harness **66/66** (new `phone source` test, 24 checks:
  playing phone session becomes the card source, `phonePick` picks the newest
  playing session, card transport posts to the phone package, daemon track
  returns when the phone goes idle); compat PASS (no post-Chrome-69 features);
  `verify_image.py` 38/38; two consecutive builds byte-identical.
- Not flashed; not verified on the real panel, the real tether
  (`172.16.42.1:8477` from the Car Thing), a real OS3 sign-in or gateway key.
  Phone side is OS3Thing Media Helper 0.2.0.

## 1.4.6 - duplicate phone strip removed, weather block and inline AM/PM

- Merged the weather layout branch (enlarged weather block and sunrise/sunset, AM/PM inline on the clock digits) with the branch that removes the duplicate #np-phone strip from the playing card. The playing card is the only player; transport controls still route to the phone helper while a phone session is playing.
- Page harness 69/69 (includes phone source routing and inline AM/PM tests), Chrome 69 compat PASS, verify_image.py 39/39, two builds byte-identical.

## 1.4.7 - mascot accessories removed and static boot splash

- Merged the mascot and splash pass onto 1.4.6: headphones, rain hat and beanie removed from the home mascot; idle bob, ear flicks and music-playing dance kept.
- Boot splash is now a static image (ui/splash-bg.png only, no splash-outline.png); "OS3" solid white #FFFFFF and "Thing" in Rabbit Tech Orange #FF4D06 outline. Removed the old splash preview tools and updated verify_image.py and README.
- Page harness 69/69, Chrome 69 compat PASS, splash check 24/24, verify_image.py 39/39, two builds byte-identical.

## 1.4.9 - Bluetooth tether only (no headset/audio profiles)

- The phone now sees the OS3Thing only as a PAN (Bluetooth internet) peer. Phones no longer connect it for call audio / Bluetooth telephony (HFP).
- Stock Mira's `/etc/sv/bluetoothd/conf` ran `bluetoothd -P bap,bass,csip,mcp,ccp,vcp,micp`. In the image's BlueZ 5.86 `-P` is **noplugin** (modules NOT to load), so those seven LE-audio modules were already off; the module still advertising telephony/headset was `hfp` (HFP AG/HF in profiles/audio/telephony.c + hfp-hf.c), together with classic `a2dp`/`avrcp` and the remaining audio modules (`tmap`, `gmap`, `asha`).
- New overlay `etc/sv/bluetoothd/conf` (0644) keeps the `-P` noplugin list and adds every audio/call module: `OPTS="-P hfp,a2dp,avrcp,bap,bass,csip,mcp,ccp,vcp,micp,tmap,gmap,asha"`. The `network` module (PAN/BNEP) and the pairing agent are untouched, so the tether and pairing flow keep working.
- `build_image.py` gained `OVERLAY_CONFIG_FILES` (0644 files that replace stock configs, same debugfs path as data files); `verify_image.py` checks the conf matches the overlay, is 0644, and disables all 13 audio/call modules while leaving `network` enabled.
- Also included from 1.4.8: the OS3 card is labelled as a gateway chat, separate from OS3 chats (ui/app-os3.js).
- Not verified on hardware: the phone-side headset behaviour is only visible when pairing a real phone with a flashed device. Expect the phone's "calls/headset" entry for Mira to disappear; if it is already paired, the phone may need to forget and re-pair Mira for the updated services to be read.

## 1.4.10 - Rebirth theme (third skin)

- Added the r1 REBIRTH theme as a third skin in the theme switch; the switch cycles WinThing > Mira > Rebirth.
- Flat off-white ground `#F2EDE4`, ink `#111111`, Rabbit Tech orange `#FF4D06` accent; no bevels, no sky.
- T.E. influences: big numerals, small uppercase labels, plain soft-key blocks.
- Page harness 70/70, Chrome 69 compat PASS, splash check 24/24, verify_image.py 40/40, two builds byte-identical.

## 1.4.11 - Rebirth theme, dark palette

- Rebirth theme reworked to a dark palette: black ground #111111, off-white text #F2EDE4, solid accent blocks (orange hill, play, Talk, Close; amber media tile).
- Home media strip sits on a black plate so the track text is readable; text colour is set per surface by theme tokens.
- Rebirth skin only; WinThing and Mira unchanged.
- Page harness 70/70, Chrome 69 compat PASS, splash check 24/24, verify_image.py 40/40, two builds byte-identical.
