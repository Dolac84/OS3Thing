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
